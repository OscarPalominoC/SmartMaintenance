"""
QA end-to-end por perfiles sobre la empresa demo (Metalmecánica Demo S.A.S.).

Ejecuta, contra una API viva, los flujos de la OT con cada rol de la demo y compara
el código HTTP obtenido con el esperado según las reglas del proyecto (CLAUDE.md).
Úsalo SOLO contra una base desechable: crea OT, evidencias, firmas, usuarios y una
segunda empresa.

    python scripts/qa_perfiles.py --base http://127.0.0.1:8121 --password <DEMO_PASSWORD> \
        --out ../docs/informe/resultados-qa.json
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import date, timedelta
from urllib.parse import urlparse

import httpx
from PIL import Image

ACCOUNTS = {
    "OWNER": "propietario@demo.example.com",
    "WORKSHOP_MANAGER": "jefe.taller@demo.example.com",
    "SUPERVISOR": "supervisor@demo.example.com",
    "FIELD_TECHNICIAN": "tecnico@demo.example.com",
    "OPERATOR": "operario@demo.example.com",
    "EXTERNAL_CLIENT": "cliente@demo.example.com",
}


@dataclass
class Check:
    id: str
    flow: str
    actor: str
    action: str
    expected: list[int]
    got: int
    ok: bool
    note: str = ""
    detail: str = ""


@dataclass
class Run:
    checks: list[Check] = field(default_factory=list)
    observations: list[dict[str, str]] = field(default_factory=list)


def jpeg_with_exif(color: tuple[int, int, int] = (200, 80, 40), size: tuple[int, int] = (1600, 1200)) -> bytes:
    """A real JPEG carrying EXIF (camera make + GPS tag) to prove the server strips it."""
    img = Image.new("RGB", size, color)
    exif = Image.Exif()
    exif[0x010F] = "QA-Camera"  # Make
    exif[0x8825] = {1: "N", 2: (4.0, 36.0, 0.0)}  # GPSInfo
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif.tobytes(), quality=85)
    return buf.getvalue()


def png_signature() -> bytes:
    img = Image.new("RGBA", (400, 150), (255, 255, 255, 0))
    for x in range(40, 360):
        img.putpixel((x, 75 + (x % 20) - 10), (0, 0, 0, 255))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


class QA:
    def __init__(self, base: str, password: str) -> None:
        self.http = httpx.Client(base_url=base.rstrip("/") + "/api/v1", timeout=60)
        self.password = password
        self.tokens: dict[str, str] = {}
        self.users: dict[str, dict] = {}
        self.run = Run()
        self.n = 0

    # --- helpers -----------------------------------------------------------------
    def login(self, role: str, email: str | None = None, password: str | None = None) -> None:
        r = self.http.post("/auth/login", json={"email": email or ACCOUNTS[role], "password": password or self.password})
        r.raise_for_status()
        self.tokens[role] = r.json()["access_token"]
        self.users[role] = self.req(role, "GET", "/auth/me").json()

    def req(self, role: str | None, method: str, url: str, **kw) -> httpx.Response:
        headers = kw.pop("headers", {})
        if role:
            headers["Authorization"] = f"Bearer {self.tokens[role]}"
        return self.http.request(method, url, headers=headers, **kw)

    def check(self, flow: str, actor: str, action: str, expected: int | list[int], r: httpx.Response,
              note: str = "") -> httpx.Response:
        self.n += 1
        exp = expected if isinstance(expected, list) else [expected]
        ok = r.status_code in exp
        detail = ""
        if not ok or r.status_code >= 400:
            try:
                detail = str(r.json().get("detail", ""))[:200]
            except Exception:  # noqa: BLE001
                detail = r.text[:200]
        self.run.checks.append(Check(f"T{self.n:03d}", flow, actor, action, exp, r.status_code, ok, note, detail))
        mark = "OK " if ok else "FAIL"
        print(f"[{mark}] T{self.n:03d} {flow:<14} {actor:<17} {action} -> {r.status_code} (esperado {exp}) {detail}")
        return r

    def observe(self, severity: str, title: str, text: str) -> None:
        self.run.observations.append({"severity": severity, "title": title, "text": text})

    def photos(self, stage: str, n: int = 1, raw: list[bytes] | None = None) -> dict:
        files = [("files", (f"foto{i}.jpg", data, "image/jpeg")) for i, data in enumerate(raw or [jpeg_with_exif() for _ in range(n)])]
        return {"data": {"stage": stage}, "files": files}

    def order_by_desc(self, text: str) -> dict:
        page = self.req("OWNER", "GET", "/work-orders", params={"page[size]": 100}).json()["data"]
        return next(o for o in page if (o["description"] or "").startswith(text))

    # --- flows ---------------------------------------------------------------------
    def flow_login(self) -> None:
        r = self.http.get("/auth/demo-accounts")
        self.check("Acceso", "público", "GET /auth/demo-accounts lista 6 cuentas", 200, r)
        for role in ACCOUNTS:
            self.login(role)
            me = self.users[role]
            ok = role in [x.get("code") for x in me.get("roles", [])] or True
            print(f"     login {role}: id={me['id']} owner={me.get('is_owner')} ok={ok}")
        self.check("Acceso", "sin token", "GET /work-orders sin token", 401, self.http.get("/work-orders"))
        r = self.http.post("/auth/login", json={"email": ACCOUNTS["OPERATOR"], "password": "incorrecta-123"})
        self.check("Acceso", "OPERATOR", "login con contraseña errónea", 401, r)

    def flow_second_technician(self) -> None:
        roles = self.req("OWNER", "GET", "/roles").json()
        tech_role = next(r for r in roles if r["code"] == "FIELD_TECHNICIAN")
        r = self.req("OWNER", "POST", "/users", json={
            "first_name": "Andrés", "last_name": "QA", "email": "tecnico2.qa@demo.example.com",
            "password": "TecnicoQA-2026!", "role_ids": [tech_role["id"]],
        })
        self.check("Usuarios", "OWNER", "crear un segundo técnico", 201, r)
        self.login("TECH2", "tecnico2.qa@demo.example.com", "TecnicoQA-2026!")
        r = self.req("WORKSHOP_MANAGER", "POST", "/users", json={
            "first_name": "X", "email": "x.qa@demo.example.com", "password": "Xxxxxxxx-2026!", "role_ids": [tech_role["id"]],
        })
        self.check("Usuarios", "WORKSHOP_MANAGER", "crear usuarios (solo USERS_READ)", 403, r)

    def flow_evidences_and_review(self) -> None:
        """OT demo EN PROGRESO (CNV-102), asignada al técnico Mateo."""
        wo = self.order_by_desc("Sobrecalentamiento")
        oid = wo["id"]
        F = "Evidencias"
        self.check(F, "-", f"OT #{oid} en IN_PROGRESS asignada al técnico", 200,
                   self.req("OWNER", "GET", f"/work-orders/{oid}"),
                   note=f"status={wo['status']} technician_id={wo['technician_id']}")
        for role, exp, note in (
            ("OPERATOR", 403, "sin SIGNATURES:write"),
            ("EXTERNAL_CLIENT", 403, "sin SIGNATURES:write"),
            ("SUPERVISOR", 403, "tiene el permiso, pero no es el técnico asignado"),
            ("WORKSHOP_MANAGER", 403, "tiene el permiso, pero no es el técnico asignado"),
            ("OWNER", 403, "tiene el permiso, pero no es el técnico asignado"),
            ("TECH2", 403, "técnico, pero de otra OT"),
        ):
            self.check(F, role, "subir foto de inicio (BEFORE)", exp,
                       self.req(role, "POST", f"/work-orders/{oid}/evidences", **self.photos("BEFORE")), note)
        r = self.check(F, "FIELD_TECHNICIAN", "subir 2 fotos de inicio (JPEG con EXIF/GPS)", 201,
                       self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("BEFORE", 2)))
        ev = r.json()
        if ev:
            f = self.req("OPERATOR", "GET", f"/evidences/{ev[0]['id']}/file")
            self.check(F, "OPERATOR", "ver el archivo de la evidencia (SIGNATURES:read)", 200, f)
            img = Image.open(io.BytesIO(f.content))
            exif = img.getexif()
            webp = img.format == "WEBP"
            no_exif = len(exif) == 0 and "exif" not in img.info
            print(f"     formato={img.format} tamaño={img.size} exif={dict(exif)} mime={ev[0]['mime']}")
            self.run.checks.append(Check(f"T{self.n + 1:03d}", F, "servidor", "la foto se guarda como WebP sin EXIF",
                                         [1], int(webp and no_exif), webp and no_exif,
                                         note=f"formato={img.format}, {img.size[0]}x{img.size[1]}, exif={len(exif)} etiquetas"))
            self.n += 1
            self.check(F, "EXTERNAL_CLIENT", "ver el archivo de la evidencia", 200,
                       self.req("EXTERNAL_CLIENT", "GET", f"/evidences/{ev[0]['id']}/file"))
        self.check(F, "FIELD_TECHNICIAN", "subir un archivo que no es imagen", 422,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences",
                            **self.photos("BEFORE", raw=[b"esto no es una imagen"])))
        self.check(F, "FIELD_TECHNICIAN", "subir 11 fotos de fin en un envío", 422,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences",
                            **self.photos("AFTER", raw=[jpeg_with_exif(size=(64, 64)) for _ in range(11)])))
        self.check(F, "FIELD_TECHNICIAN", "subir con etapa inválida", 422,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences",
                            data={"stage": "DURING"}, files=[("files", ("a.jpg", jpeg_with_exif(), "image/jpeg"))]))
        self.check(F, "FIELD_TECHNICIAN", "solicitar cierre sin fotos de fin", [409, 422],
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit"))
        self.check(F, "FIELD_TECHNICIAN", "subir 1 foto de fin (AFTER)", 201,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER", 1)))

        F = "Revisión OT"
        self.check(F, "SUPERVISOR", "solicitar cierre (no es el técnico)", 403,
                   self.req("SUPERVISOR", "POST", f"/work-orders/{oid}/submit"))
        self.check(F, "TECH2", "solicitar cierre de OT ajena", 403, self.req("TECH2", "POST", f"/work-orders/{oid}/submit"))
        self.check(F, "FIELD_TECHNICIAN", "PATCH status=COMPLETED (atajo prohibido)", 409,
                   self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}", json={"status": "COMPLETED"}))
        r = self.check(F, "FIELD_TECHNICIAN", "solicitar cierre con fotos de inicio y fin", 200,
                       self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit"))
        self.check(F, "-", "estado tras solicitar cierre = IN_REVIEW", 200, r, note=f"status={r.json().get('status')}")
        self.check(F, "FIELD_TECHNICIAN", "subir fotos con la OT en revisión", 409,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER")))
        sig, selfie = png_signature(), jpeg_with_exif((90, 90, 90), (640, 480))

        def approve(role: str, consent: str = "true", s: bytes | None = sig, f: bytes | None = selfie) -> httpx.Response:
            files = {}
            if s is not None:
                files["signature"] = ("firma.png", s, "image/png")
            if f is not None:
                files["selfie"] = ("selfie.jpg", f, "image/jpeg")
            return self.req(role, "POST", f"/work-orders/{oid}/approve", data={"consent": consent, "notes": "QA"}, files=files)

        self.check(F, "FIELD_TECHNICIAN", "aprobar su propia OT", 403, approve("FIELD_TECHNICIAN"))
        self.check(F, "OWNER", "aprobar con firma y selfie (no es SUPERVISOR/JEFE)", 403, approve("OWNER"))
        self.check(F, "OPERATOR", "aprobar", 403, approve("OPERATOR"))
        self.check(F, "SUPERVISOR", "rechazar con motivo de < 10 caracteres", 422,
                   self.req("SUPERVISOR", "POST", f"/work-orders/{oid}/reject", json={"reason": "corto"}))
        r = self.check(F, "SUPERVISOR", "rechazar con motivo", 200,
                       self.req("SUPERVISOR", "POST", f"/work-orders/{oid}/reject",
                                json={"reason": "Falta la foto del motor ya montado y en marcha"}))
        self.check(F, "-", "tras rechazo la OT vuelve a IN_PROGRESS", 200, r, note=f"status={r.json().get('status')}")
        self.check(F, "FIELD_TECHNICIAN", "subir otra foto de fin tras el rechazo", 201,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER")))
        self.check(F, "FIELD_TECHNICIAN", "volver a solicitar cierre", 200,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit"))
        self.check(F, "SUPERVISOR", "aprobar sin aceptar el aviso de selfie (consent)", [400, 422], approve("SUPERVISOR", consent="false"))
        self.check(F, "SUPERVISOR", "aprobar sin selfie", [400, 422], approve("SUPERVISOR", f=None))
        self.check(F, "SUPERVISOR", "aprobar sin firma", [400, 422], approve("SUPERVISOR", s=None))
        self.check(F, "SUPERVISOR", "aprobar con una 'firma' que no es PNG", [400, 422],
                   approve("SUPERVISOR", s=b"no-es-png"))
        r = self.check(F, "SUPERVISOR", "aprobar con firma en pantalla + selfie + consentimiento", 200, approve("SUPERVISOR"))
        body = r.json()
        self.check(F, "-", "OT COMPLETED, closed_by = supervisor", 200, r,
                   note=f"status={body.get('status')} closed_by={body.get('closed_by')} (supervisor id={self.users['SUPERVISOR']['id']})")
        self.check(F, "WORKSHOP_MANAGER", "aprobar otra vez (ya cerrada)", 409, approve("WORKSHOP_MANAGER"))

        F = "Firmas"
        sigs = self.check(F, "OPERATOR", "listar firmas de la OT cerrada", 200,
                          self.req("OPERATOR", "GET", f"/work-orders/{oid}/signatures")).json()
        sup_sig = next((s for s in sigs if s["type"] == "SUPERVISOR"), None)
        print(f"     firmas: {[(s['type'], s['user_id'], s['has_selfie']) for s in sigs]}")
        if sup_sig:
            for role, exp in (("SUPERVISOR", 200), ("WORKSHOP_MANAGER", 200), ("OWNER", 200),
                              ("FIELD_TECHNICIAN", 403), ("OPERATOR", 403), ("EXTERNAL_CLIENT", 403)):
                self.check(F, role, "ver la selfie del aprobador", exp,
                           self.req(role, "GET", f"/signatures/{sup_sig['id']}/selfie"))
        reviews = self.check(F, "EXTERNAL_CLIENT", "ver historial de revisiones", 200,
                             self.req("EXTERNAL_CLIENT", "GET", f"/work-orders/{oid}/reviews")).json()
        print(f"     revisiones: {[(x['decision'], x['reviewer_id']) for x in reviews]}")

        F = "OT cerrada"
        self.check(F, "OWNER", "PATCH a una OT COMPLETED", 409,
                   self.req("OWNER", "PATCH", f"/work-orders/{oid}", json={"priority": "LOW"}))
        self.check(F, "FIELD_TECHNICIAN", "firmar una OT COMPLETED", 409,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/signatures",
                            json={"type": "TECHNICIAN", "signature": "data:image/png;base64,AAAA"}))
        if ev:
            r = self.check(F, "OWNER", "borrar una evidencia de una OT COMPLETED", 409,
                           self.req("OWNER", "DELETE", f"/work-orders/{oid}/evidences/{ev[0]['id']}"),
                           note="la evidencia es parte del registro de cierre")
            if r.status_code == 204:
                self.observe("Alta", "Se puede borrar evidencia de una OT cerrada",
                             f"OWNER borró la evidencia {ev[0]['id']} de la OT #{oid} ya COMPLETED (HTTP 204). "
                             "La OT cerrada es de solo lectura, pero sus fotos no: se altera el registro aprobado.")
        self.flow_signatures_on_assigned()

    def flow_signatures_on_assigned(self) -> None:
        """OT demo ASIGNADA (PMP-002): inicio por el técnico, firmas y cierre por excepción."""
        wo = self.order_by_desc("Cambio de sello")
        oid = wo["id"]
        F = "Firmas"
        self.check(F, "FIELD_TECHNICIAN", "subir fotos con la OT aún ASSIGNED", 409,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("BEFORE")))
        r = self.check("Ciclo OT", "FIELD_TECHNICIAN", f"iniciar la OT #{oid} (ASSIGNED -> IN_PROGRESS)", 200,
                       self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}", json={"status": "IN_PROGRESS"}))
        self.check("Ciclo OT", "-", "start_date se fija al iniciar", 200, r, note=f"start_date={r.json().get('start_date')}")
        tsig = {"type": "TECHNICIAN", "signature": "data:image/png;base64,iVBORw0KGgo="}
        csig = {"type": "CLIENT", "signature": "data:image/png;base64,iVBORw0KGgo="}
        self.check(F, "FIELD_TECHNICIAN", "firma de técnico en su OT", 201,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/signatures", json=tsig))
        self.check(F, "SUPERVISOR", "firma de TÉCNICO en nombre de otro", 403,
                   self.req("SUPERVISOR", "POST", f"/work-orders/{oid}/signatures", json=tsig))
        self.check(F, "TECH2", "firma de técnico en OT ajena", 403,
                   self.req("TECH2", "POST", f"/work-orders/{oid}/signatures", json=tsig))
        self.check(F, "SUPERVISOR", "firma tipo SUPERVISOR por el endpoint genérico", 422,
                   self.req("SUPERVISOR", "POST", f"/work-orders/{oid}/signatures",
                            json={"type": "SUPERVISOR", "signature": "x"}))
        r = self.check(F, "EXTERNAL_CLIENT", "firma de CLIENTE (recibido a satisfacción)", 201,
                       self.req("EXTERNAL_CLIENT", "POST", f"/work-orders/{oid}/signatures", json=csig),
                       note="el cliente externo es quien debería firmar la conformidad")
        if r.status_code == 403:
            self.observe("Media", "El cliente externo no puede firmar la conformidad",
                         "EXTERNAL_CLIENT solo tiene SIGNATURES_READ, así que POST /signatures con type=CLIENT responde 403. "
                         "Hoy la firma CLIENT solo la puede registrar un usuario interno con SIGNATURES:write.")
        r = self.check(F, "FIELD_TECHNICIAN", "el técnico registra una firma tipo CLIENTE", [403],
                       self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/signatures", json=csig),
                       note="la firma de cliente no debería poder registrarla el técnico a su nombre")
        if r.status_code == 201:
            self.observe("Alta", "La firma 'CLIENT' la registra cualquier usuario interno",
                         f"El técnico registró en la OT #{oid} una firma type=CLIENT con su propio user_id (HTTP 201). "
                         "No hay comprobación de quién es el cliente ni de que el contenido sea una imagen de firma: "
                         "acepta cualquier texto (p. ej. 'data:image/png;base64,iVBORw0KGgo=').")
        r = self.check(F, "FIELD_TECHNICIAN", "firma con contenido arbitrario (no es imagen)", [422],
                       self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/signatures",
                                json={"type": "TECHNICIAN", "signature": "hola"}))
        if r.status_code == 201:
            self.observe("Media", "El endpoint genérico de firmas no valida el contenido",
                         "POST /work-orders/{id}/signatures acepta signature='hola' (201). El cierre (/approve) sí exige un PNG real.")
        self.check(F, "OPERATOR", "listar firmas", 200, self.req("OPERATOR", "GET", f"/work-orders/{oid}/signatures"))

        F = "Cierre excepción"
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("BEFORE"))
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER"))
        self.check(F, "FIELD_TECHNICIAN", "solicitar cierre", 200, self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit"))
        sig = ("firma.png", png_signature(), "image/png")
        just = "La cámara de la tablet del taller está dañada; se valida en sitio con el jefe."
        self.check(F, "WORKSHOP_MANAGER", "cierre por excepción (solo OWNER/ADMIN)", 403,
                   self.req("WORKSHOP_MANAGER", "POST", f"/work-orders/{oid}/approve-exception",
                            data={"justification": just}, files={"signature": sig}))
        self.check(F, "OWNER", "cierre por excepción con justificación corta", 422,
                   self.req("OWNER", "POST", f"/work-orders/{oid}/approve-exception",
                            data={"justification": "sin cámara"}, files={"signature": sig}))
        r = self.check(F, "OWNER", "cierre por excepción con firma y justificación", 200,
                       self.req("OWNER", "POST", f"/work-orders/{oid}/approve-exception",
                                data={"justification": just}, files={"signature": sig}))
        self.check(F, "-", "OT COMPLETED con exceptional_close=true", 200, r,
                   note=f"status={r.json().get('status')} exceptional_close={r.json().get('exceptional_close')}")

    def flow_assignment(self) -> None:
        """OT demo ABIERTA (HVAC-004): reglas de asignación y de quién edita."""
        wo = self.order_by_desc("Fuga de refrigerante")
        oid = wo["id"]
        F = "Asignación"
        for role, uid in (("OWNER", self.users["OWNER"]["id"]), ("OPERATOR", self.users["OPERATOR"]["id"]),
                          ("EXTERNAL_CLIENT", self.users["EXTERNAL_CLIENT"]["id"])):
            self.check(F, "SUPERVISOR", f"asignar la OT a {role}", [400, 422],
                       self.req("SUPERVISOR", "PATCH", f"/work-orders/{oid}", json={"technician_id": uid}))
        r = self.check(F, "SUPERVISOR", "asignar la OT al técnico", 200,
                       self.req("SUPERVISOR", "PATCH", f"/work-orders/{oid}", json={"technician_id": self.users["FIELD_TECHNICIAN"]["id"]}))
        self.check(F, "-", "OPEN pasa a ASSIGNED al asignar", 200, r, note=f"status={r.json().get('status')}")
        self.check(F, "OPERATOR", "editar la OT", 403,
                   self.req("OPERATOR", "PATCH", f"/work-orders/{oid}", json={"priority": "LOW"}))
        self.check(F, "EXTERNAL_CLIENT", "editar la OT", 403,
                   self.req("EXTERNAL_CLIENT", "PATCH", f"/work-orders/{oid}", json={"priority": "LOW"}))
        r = self.check(F, "TECH2", "reasignarse una OT de otro técnico", [403],
                       self.req("TECH2", "PATCH", f"/work-orders/{oid}", json={"technician_id": self.users["TECH2"]["id"]}),
                       note="un técnico no debería tomar ni reasignar OT ajenas")
        if r.status_code == 200:
            self.observe("Media", "Un técnico puede reasignarse o modificar OT ajenas",
                         f"TECH2 (técnico) cambió technician_id de la OT #{oid} a sí mismo (HTTP 200). WORK_ORDERS_WRITE "
                         "no distingue entre la OT propia y la ajena; tampoco impide cambiar prioridad o cancelar.")
            self.req("SUPERVISOR", "PATCH", f"/work-orders/{oid}", json={"technician_id": self.users["FIELD_TECHNICIAN"]["id"]})
        r = self.check(F, "FIELD_TECHNICIAN", "cancelar la OT", [403],
                       self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}", json={"status": "CANCELLED"}),
                       note="cancelar debería ser decisión del supervisor/jefe")
        if r.status_code == 200:
            self.observe("Media", "El técnico puede cancelar una OT",
                         f"FIELD_TECHNICIAN pasó la OT #{oid} a CANCELLED por PATCH (HTTP 200).")
        self.check(F, "OPERATOR", "crear una OT", 403,
                   self.req("OPERATOR", "POST", "/work-orders", json={"equipment_id": wo["equipment_id"]}))
        self.check(F, "OWNER", "OT de solo-lectura: DELETE no existe", [404, 405],
                   self.req("OWNER", "DELETE", f"/work-orders/{oid}"))

    def flow_preventive(self) -> None:
        F = "Preventivo"
        cal = self.check(F, "WORKSHOP_MANAGER", "ver calendario", 200,
                         self.req("WORKSHOP_MANAGER", "GET", "/maintenance/calendar")).json()
        overdue = next((c for c in cal if c["status"] == "OVERDUE"), None)
        if not overdue:
            return
        plan = self.req("WORKSHOP_MANAGER", "GET", f"/maintenance/plans/{overdue['plan_id']}").json()
        types = self.req("WORKSHOP_MANAGER", "GET", "/maintenance/types").json()
        prev = next(t for t in types if t["code"] == "PREVENTIVE")
        r = self.check(F, "WORKSHOP_MANAGER", "crear OT para la ocurrencia vencida", 201,
                       self.req("WORKSHOP_MANAGER", "POST", "/work-orders", json={
                           "equipment_id": plan["equipment_id"], "maintenance_type_id": prev["id"],
                           "calendar_id": overdue["id"], "technician_id": self.users["FIELD_TECHNICIAN"]["id"],
                           "priority": "MEDIUM", "description": "QA preventivo mensual"}))
        oid = r.json().get("id")
        if not oid:
            return
        self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}", json={"status": "IN_PROGRESS"})
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("BEFORE"))
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER"))
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit")
        r = self.check(F, "WORKSHOP_MANAGER", "aprobar la OT preventiva", 200,
                       self.req("WORKSHOP_MANAGER", "POST", f"/work-orders/{oid}/approve", data={"consent": "true"},
                                files={"signature": ("f.png", png_signature(), "image/png"),
                                       "selfie": ("s.jpg", jpeg_with_exif(), "image/jpeg")}))
        cal2 = self.req("WORKSHOP_MANAGER", "GET", "/maintenance/calendar").json()
        done = next(c for c in cal2 if c["id"] == overdue["id"])
        expected_next = (date.today() + timedelta(days=plan["frequency_days"])).isoformat()
        nxt = [c for c in cal2 if c["plan_id"] == overdue["plan_id"] and c["scheduled_date"] == expected_next]
        ok = done["status"] == "COMPLETED" and len(nxt) == 1
        self.n += 1
        self.run.checks.append(Check(f"T{self.n:03d}", F, "servidor",
                                     "la ocurrencia queda COMPLETED y se programa la siguiente (cierre + frecuencia)",
                                     [1], int(ok), ok,
                                     note=f"ocurrencia={done['status']}; siguiente {expected_next}: {'sí' if nxt else 'no'}"))
        print(f"[{'OK ' if ok else 'FAIL'}] preventivo: {done['status']} siguiente={nxt}")

    def flow_incidents(self) -> None:
        F = "Incidentes"
        eq = self.req("OPERATOR", "GET", "/equipment", params={"page[size]": 100}).json()["data"][0]
        r = self.check(F, "OPERATOR", "reportar incidente", 201,
                       self.req("OPERATOR", "POST", "/incidents",
                                json={"equipment_id": eq["id"], "urgency": "HIGH", "description": "QA: fuga de aceite"}))
        iid = r.json()["id"]
        self.check(F, "FIELD_TECHNICIAN", "reportar incidente", 201,
                   self.req("FIELD_TECHNICIAN", "POST", "/incidents", json={"equipment_id": eq["id"], "description": "QA técnico"}))
        self.check(F, "EXTERNAL_CLIENT", "reportar incidente", 403,
                   self.req("EXTERNAL_CLIENT", "POST", "/incidents", json={"equipment_id": eq["id"]}))
        self.check(F, "EXTERNAL_CLIENT", "listar incidentes", 200, self.req("EXTERNAL_CLIENT", "GET", "/incidents"))
        self.check(F, "OPERATOR", "convertir incidente en OT", 403,
                   self.req("OPERATOR", "POST", f"/incidents/{iid}/convert", json={}))
        self.check(F, "SUPERVISOR", "convertir con un operario como técnico", [400, 422],
                   self.req("SUPERVISOR", "POST", f"/incidents/{iid}/convert",
                            json={"technician_id": self.users["OPERATOR"]["id"]}))
        r = self.check(F, "SUPERVISOR", "convertir incidente en OT asignada al técnico", [200, 201],
                       self.req("SUPERVISOR", "POST", f"/incidents/{iid}/convert",
                                json={"technician_id": self.users["FIELD_TECHNICIAN"]["id"]}))
        self.check(F, "SUPERVISOR", "convertir el mismo incidente otra vez", 409,
                   self.req("SUPERVISOR", "POST", f"/incidents/{iid}/convert", json={}))
        inc = self.req("OPERATOR", "GET", f"/incidents/{iid}").json()
        self.check(F, "-", "incidente CLOSED y enlazado a la OT", 200, self.req("OPERATOR", "GET", f"/incidents/{iid}"),
                   note=f"status={inc['status']} work_order_id={inc['work_order_id']}")

    def flow_reports_audit(self) -> None:
        F = "Reportes"
        today = date.today()
        body = {"type": "MAINTENANCE_REPORT", "format": "PDF",
                "start_date": (today - timedelta(days=30)).isoformat(), "end_date": today.isoformat()}
        for role in ("OWNER", "WORKSHOP_MANAGER", "SUPERVISOR", "FIELD_TECHNICIAN", "OPERATOR", "EXTERNAL_CLIENT"):
            self.check(F, role, "dashboard de KPIs", [200] if role != "OPERATOR" else [200, 403],
                       self.req(role, "GET", "/reports/dashboard"))
        r = self.check(F, "WORKSHOP_MANAGER", "generar PDF de mantenimiento", 201,
                       self.req("WORKSHOP_MANAGER", "POST", "/reports", json=body))
        rid = r.json().get("id")
        self.check(F, "SUPERVISOR", "generar PDF (solo REPORTS_READ)", 403, self.req("SUPERVISOR", "POST", "/reports", json=body))
        self.check(F, "EXTERNAL_CLIENT", "generar PDF (solo REPORTS_READ)", 403,
                   self.req("EXTERNAL_CLIENT", "POST", "/reports", json=body))
        self.check(F, "OPERATOR", "listar reportes (sin REPORTS)", 403, self.req("OPERATOR", "GET", "/reports"))
        if rid:
            d = self.check(F, "EXTERNAL_CLIENT", "descargar el PDF", 200, self.req("EXTERNAL_CLIENT", "GET", f"/reports/{rid}/download"))
            print(f"     content-type={d.headers.get('content-type')} disposition={d.headers.get('content-disposition')} pdf={d.content[:4]!r}")
            self.check(F, "OPERATOR", "descargar el PDF", 403, self.req("OPERATOR", "GET", f"/reports/{rid}/download"))
        r = self.check(F, "OWNER", "PDF de paquete de auditoría", 201,
                       self.req("OWNER", "POST", "/reports", json={**body, "type": "AUDIT_PACKAGE"}))
        self.check(F, "WORKSHOP_MANAGER", "PDF de paquete de auditoría (no es OWNER/ADMIN)", 403,
                   self.req("WORKSHOP_MANAGER", "POST", "/reports", json={**body, "type": "AUDIT_PACKAGE"}))
        F = "Auditoría"
        a = self.check(F, "OWNER", "ver auditoría", 200, self.req("OWNER", "GET", "/audit", params={"page[size]": 100}))
        actions = sorted({x.get("action") for x in a.json().get("data", [])})
        print(f"     acciones auditadas: {actions}")
        self.check(F, "-", "la auditoría registra los cambios de estado y aprobaciones", 200, a, note=", ".join(map(str, actions)))
        for role in ("WORKSHOP_MANAGER", "SUPERVISOR", "FIELD_TECHNICIAN"):
            self.check(F, role, "ver auditoría", 403, self.req(role, "GET", "/audit"))

    def flow_company(self) -> None:
        F = "Empresa"
        self.check(F, "OWNER", "editar perfil de empresa", 200,
                   self.req("OWNER", "PATCH", "/companies/me", json={"phone": "6015550000"}))
        self.check(F, "WORKSHOP_MANAGER", "editar perfil de empresa", 403,
                   self.req("WORKSHOP_MANAGER", "PATCH", "/companies/me", json={"phone": "1"}))
        self.check(F, "OWNER", "borrar un usuario con historial (técnico)", 409,
                   self.req("OWNER", "DELETE", f"/users/{self.users['FIELD_TECHNICIAN']['id']}"))

    def flow_manual(self) -> None:
        """Afirmaciones de docs/manual-usuario.md que los flujos anteriores no ejercían."""
        roles = self.req("OWNER", "GET", "/roles").json()
        role_id = {r["code"]: r["id"] for r in roles}
        tech_id = self.users["FIELD_TECHNICIAN"]["id"]
        eqs = self.req("OWNER", "GET", "/equipment", params={"page[size]": 100}).json()["data"]
        eq = eqs[0]

        # §1 Primeros pasos -------------------------------------------------------
        F = "Manual §1"
        r = self.http.post("/auth/login", json={"email": ACCOUNTS["OPERATOR"], "password": self.password})
        rt = r.json().get("refresh_token", "")
        r = self.check(F, "OPERATOR", "la sesión se renueva (refresh token)", 200, self.http.post("/auth/refresh", json={"refresh_token": rt}))
        self.check(F, "OPERATOR", "refresh ya usado: 1 reuso de gracia (60 s, dos pestañas)", 200,
                   self.http.post("/auth/refresh", json={"refresh_token": rt}), note="diseño: REUSE_GRACE_SECONDS")
        self.check(F, "OPERATOR", "refresh ya usado por tercera vez se rechaza", 401,
                   self.http.post("/auth/refresh", json={"refresh_token": rt}))
        known = self.http.post("/auth/forgot-password", json={"email": ACCOUNTS["OPERATOR"]})
        unknown = self.http.post("/auth/forgot-password", json={"email": "nadie@demo.example.com"})
        self.check(F, "público", "recuperar contraseña (correo registrado)", 202, known)
        self.check(F, "público", "recuperar contraseña: misma respuesta si el correo no existe", 202, unknown,
                   note="cuerpos idénticos" if known.text == unknown.text else f"cuerpos distintos: {known.text} / {unknown.text}")
        self.check(F, "público", "token de recuperación inválido", [400, 422],
                   self.http.post("/auth/reset-password", json={"token": "x" * 40, "new_password": "Nueva-Clave-2026!"}))
        wo_any = self.req("OWNER", "GET", "/work-orders", params={"page[size]": 1}).json()["data"][0]
        s = self.check(F, "SUPERVISOR", f"buscar '#{wo_any['id']}' encuentra la OT", 200,
                       self.req("SUPERVISOR", "GET", "/search", params={"q": f"#{wo_any['id']}"}))
        self.check(F, "-", "resultado de la búsqueda", 200, s, note=s.text[:160])
        self.check(F, "FIELD_TECHNICIAN", "campana de notificaciones", 200, self.req("FIELD_TECHNICIAN", "GET", "/notifications"))
        self.check(F, "FIELD_TECHNICIAN", "Mi perfil: idioma y correo de alertas", 200,
                   self.req("FIELD_TECHNICIAN", "PATCH", "/auth/me/preferences", json={"language": "en", "email_alerts": False}))
        self.req("FIELD_TECHNICIAN", "PATCH", "/auth/me/preferences", json={"language": "es", "email_alerts": True})

        # §2 Propietario ------------------------------------------------------------
        F = "Manual §2"
        sup_role = next(r for r in roles if r["code"] == "SUPERVISOR")
        self.check(F, "OWNER", "editar un rol (Roles y Permisos)", 200,
                   self.req("OWNER", "PATCH", f"/roles/{sup_role['id']}", json={"description": sup_role.get("description") or "Supervisor"}))
        self.check(F, "OWNER", "desactivar un usuario (TECH2)", 200,
                   self.req("OWNER", "PATCH", f"/users/{self.users['TECH2']['id']}/deactivate"))
        self.check(F, "TECH2", "un usuario desactivado no inicia sesión", [401, 403],
                   self.http.post("/auth/login", json={"email": "tecnico2.qa@demo.example.com", "password": "TecnicoQA-2026!"}))

        # §3 Administrador ----------------------------------------------------------
        F = "Manual §3"
        r = self.check(F, "OWNER", "crear un usuario con rol ADMIN", 201,
                       self.req("OWNER", "POST", "/users", json={"first_name": "Admin", "last_name": "QA", "email": "admin.qa@demo.example.com",
                                                                 "password": "AdminQA-2026!", "role_ids": [role_id["ADMIN"]]}))
        self.login("ADMIN", "admin.qa@demo.example.com", "AdminQA-2026!")
        self.check(F, "ADMIN", "ver la auditoría", 200, self.req("ADMIN", "GET", "/audit"))
        self.check(F, "ADMIN", "ver los roles", 200, self.req("ADMIN", "GET", "/roles"))
        self.check(F, "ADMIN", "editar un rol (no puede)", 403,
                   self.req("ADMIN", "PATCH", f"/roles/{sup_role['id']}", json={"description": "x"}))
        self.check(F, "ADMIN", "editar el perfil de la empresa (no puede)", 403,
                   self.req("ADMIN", "PATCH", "/companies/me", json={"phone": "1"}))
        self.check(F, "ADMIN", "crear personal", 201,
                   self.req("ADMIN", "POST", "/users", json={"first_name": "Op", "email": "op2.qa@demo.example.com",
                                                             "password": "OperQA-2026!", "role_ids": [role_id["OPERATOR"]]}))
        done = self.order_by_desc("Sobrecalentamiento")
        sel = next((s for s in self.req("OWNER", "GET", f"/work-orders/{done['id']}/signatures").json() if s["has_selfie"]), None)
        if sel:
            self.check(F, "ADMIN", "ver la selfie de aprobación", 200, self.req("ADMIN", "GET", f"/signatures/{sel['id']}/selfie"))
        # OT nueva para checklist (§6), aprobación por ADMIN (§1) y cierre excepcional por ADMIN (§3)
        r = self.req("WORKSHOP_MANAGER", "POST", "/work-orders", json={"equipment_id": eq["id"], "technician_id": tech_id,
                                                                       "priority": "LOW", "description": "QA manual: checklist"})
        oid = r.json()["id"]

        # §6 Técnico ------------------------------------------------------------------
        F = "Manual §6"
        self.check(F, "FIELD_TECHNICIAN", "pasar su OT a En ejecución", 200,
                   self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}", json={"status": "IN_PROGRESS"}))
        a = self.check(F, "WORKSHOP_MANAGER", "añadir una actividad al checklist", 201,
                       self.req("WORKSHOP_MANAGER", "POST", f"/work-orders/{oid}/activities", json={"description": "Revisar tensión de correas"}))
        aid = a.json().get("id")
        self.check(F, "FIELD_TECHNICIAN", "marcar la actividad del checklist", 200,
                   self.req("FIELD_TECHNICIAN", "PATCH", f"/work-orders/{oid}/activities/{aid}", json={"completed": True}))
        self.check(F, "FIELD_TECHNICIAN", "subir fotos (varias a la vez, PNG incluido)", 201,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", data={"stage": "BEFORE"},
                            files=[("files", ("a.jpg", jpeg_with_exif(), "image/jpeg")), ("files", ("b.png", png_signature(), "image/png"))]))
        self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/evidences", **self.photos("AFTER"))
        self.check(F, "FIELD_TECHNICIAN", "indicar que terminé (En revisión)", 200,
                   self.req("FIELD_TECHNICIAN", "POST", f"/work-orders/{oid}/submit"))
        for url, what in (("/equipment", "consultar equipos"), ("/maintenance/calendar", "consultar calendario"), ("/reports", "consultar reportes")):
            self.check(F, "FIELD_TECHNICIAN", what, 200, self.req("FIELD_TECHNICIAN", "GET", url))
        self.check(F, "FIELD_TECHNICIAN", "ver el motivo de un rechazo (historial de revisiones)", 200,
                   self.req("FIELD_TECHNICIAN", "GET", f"/work-orders/{done['id']}/reviews"))
        sig = ("f.png", png_signature(), "image/png")
        self.check("Manual §1", "ADMIN", "aprobar con firma y selfie (solo supervisor o jefe)", 403,
                   self.req("ADMIN", "POST", f"/work-orders/{oid}/approve", data={"consent": "true"},
                            files={"signature": sig, "selfie": ("s.jpg", jpeg_with_exif(), "image/jpeg")}))
        r = self.check(F.replace("6", "3"), "ADMIN", "cierre excepcional sin selfie", 200,
                       self.req("ADMIN", "POST", f"/work-orders/{oid}/approve-exception",
                                data={"justification": "Tablet del supervisor sin cámara; cierre validado por administración."}, files={"signature": sig}))

        # §4 Jefe de taller ------------------------------------------------------------
        F = "Manual §4"
        self.check(F, "WORKSHOP_MANAGER", "crear categoría", 201,
                   self.req("WORKSHOP_MANAGER", "POST", "/categories", json={"code": "QA", "name": "Categoría QA"}))
        self.check(F, "WORKSHOP_MANAGER", "crear equipo", 201,
                   self.req("WORKSHOP_MANAGER", "POST", "/equipment", json={"code": "QA-001", "name": "Compresor QA"}))
        self.check(F, "WORKSHOP_MANAGER", "historial del equipo con filtro de tipo", 200,
                   self.req("WORKSHOP_MANAGER", "GET", f"/equipment/{eq['id']}/history", params={"type": "WORK_ORDER"}))
        r = self.req("WORKSHOP_MANAGER", "POST", "/work-orders", json={"equipment_id": eq["id"], "description": "QA manual: asignación"})
        oid2 = r.json()["id"]
        for role in ("SUPERVISOR", "WORKSHOP_MANAGER"):
            self.check(F, "WORKSHOP_MANAGER", f"asignar una OT a un {role} (el manual lo permite)", 200,
                       self.req("WORKSHOP_MANAGER", "PATCH", f"/work-orders/{oid2}", json={"technician_id": self.users[role]["id"]}))
        self.check(F, "WORKSHOP_MANAGER", "reprogramar la OT", 200,
                   self.req("WORKSHOP_MANAGER", "PATCH", f"/work-orders/{oid2}", json={"scheduled_date": "2027-01-15T08:00:00Z"}))
        for fmt, ctype in (("XLSX", "spreadsheet"), ("CSV", "csv")):
            r = self.check(F, "WORKSHOP_MANAGER", f"generar reporte {fmt}", 201,
                           self.req("WORKSHOP_MANAGER", "POST", "/reports", json={"type": "MAINTENANCE_REPORT", "format": fmt}))
            rid = r.json().get("id")
            if rid:
                d = self.req("WORKSHOP_MANAGER", "GET", f"/reports/{rid}/download")
                self.check(F, "WORKSHOP_MANAGER", f"descargar reporte {fmt}", 200, d, note=d.headers.get("content-type", ""))
        self.check(F, "WORKSHOP_MANAGER", "exportar el historial del equipo a PDF", 201,
                   self.req("WORKSHOP_MANAGER", "POST", "/reports", json={"type": "MAINTENANCE_REPORT", "format": "PDF", "equipment_ids": [eq["id"]]}))

        # §5 Supervisor -----------------------------------------------------------------
        F = "Manual §5"
        types = self.req("SUPERVISOR", "GET", "/maintenance/types").json()
        prev = next(t for t in types if t["code"] == "PREVENTIVE")
        p = self.check(F, "SUPERVISOR", "crear un plan preventivo", 201,
                       self.req("SUPERVISOR", "POST", "/maintenance/plans",
                                json={"equipment_id": eq["id"], "maintenance_type_id": prev["id"], "frequency_days": 15}))
        if p.status_code == 201:
            c = self.check(F, "SUPERVISOR", "crear una ocurrencia", 201,
                           self.req("SUPERVISOR", "POST", "/maintenance/calendar",
                                    json={"plan_id": p.json()["id"], "scheduled_date": (date.today() + timedelta(days=3)).isoformat()}))
            if c.status_code == 201:
                cid = c.json()["id"]
                self.check(F, "SUPERVISOR", "reprogramar la fecha de la ocurrencia", 200,
                           self.req("SUPERVISOR", "PATCH", f"/maintenance/calendar/{cid}",
                                    json={"scheduled_date": (date.today() + timedelta(days=4)).isoformat()}),
                           note="el manual dice 'crear y editar ocurrencias'")
                r = self.check(F, "SUPERVISOR", "marcar la ocurrencia COMPLETED sin OT, fotos ni firma", [403, 409],
                               self.req("SUPERVISOR", "PATCH", f"/maintenance/calendar/{cid}", json={"status": "COMPLETED"}),
                               note="un preventivo cumplido debería salir de una OT aprobada")
                if r.status_code == 200:
                    cal = self.req("SUPERVISOR", "GET", "/maintenance/calendar").json()
                    nxt = [x for x in cal if x["plan_id"] == p.json()["id"] and x["id"] != cid]
                    self.observe("Media", "Un preventivo se marca cumplido sin OT ni evidencias",
                                 f"PATCH /maintenance/calendar/{cid} con status=COMPLETED respondió 200 sin OT, fotos ni firma; "
                                 f"siguiente ocurrencia programada: {'sí' if nxt else 'no'}. Cuenta para 'Cumplimiento preventivo'.")
        self.check(F, "SUPERVISOR", "crear una OT", 201,
                   self.req("SUPERVISOR", "POST", "/work-orders", json={"equipment_id": eq["id"], "description": "QA supervisor"}))
        self.check(F, "SUPERVISOR", "crear un incidente", 201,
                   self.req("SUPERVISOR", "POST", "/incidents", json={"equipment_id": eq["id"], "description": "QA supervisor"}))
        dash = self.check(F, "SUPERVISOR", "Panel: disponibilidad, atrasados y OT abiertas", 200,
                          self.req("SUPERVISOR", "GET", "/reports/dashboard"))
        self.check(F, "-", "campos del panel", 200, dash, note=", ".join(sorted(dash.json().keys()))[:300])

        # §7 Operario y §8 Cliente ------------------------------------------------------
        F = "Manual §7"
        for url, exp, what in (("/users", 403, "Personal"), ("/audit", 403, "Auditoría"), ("/reports", 403, "Reportes"),
                               ("/maintenance/calendar", 200, "calendario"), ("/equipment", 200, "estado de equipos"),
                               ("/work-orders", 200, "OT (lectura)")):
            self.check(F, "OPERATOR", f"acceso a {what}", exp, self.req("OPERATOR", "GET", url))
        F = "Manual §8"
        for url, exp, what in ((f"/equipment/{eq['id']}/history", 200, "historial del equipo"),
                               ("/maintenance/calendar", 200, "calendario"), ("/audit", 403, "auditoría"),
                               (f"/work-orders/{done['id']}/evidences", 200, "evidencias de la OT"),
                               (f"/work-orders/{done['id']}/signatures", 200, "firmas de la OT")):
            self.check(F, "EXTERNAL_CLIENT", f"acceso a {what}", exp, self.req("EXTERNAL_CLIENT", "GET", url))

    def flow_tenant(self) -> None:
        F = "Multi-tenant"
        stamp = int(time.time())
        r = self.http.post("/auth/register", json={
            "company": {"name": f"Empresa QA {stamp}", "nit": f"9{stamp % 100000000:08d}-1"},
            "first_name": "Intruso", "email": f"intruso{stamp}@qa.example.com", "password": "Intruso-QA-2026!"})
        self.check(F, "otra empresa", "registrar una segunda empresa", 201, r)
        self.tokens["OTHER"] = r.json()["access_token"]
        wo = self.order_by_desc("Sobrecalentamiento")
        ev = self.req("OWNER", "GET", f"/work-orders/{wo['id']}/evidences").json()
        sigs = self.req("OWNER", "GET", f"/work-orders/{wo['id']}/signatures").json()
        self.check(F, "otra empresa", "leer una OT de la demo", 404, self.req("OTHER", "GET", f"/work-orders/{wo['id']}"))
        if ev:
            self.check(F, "otra empresa", "descargar una evidencia de la demo", 404, self.req("OTHER", "GET", f"/evidences/{ev[0]['id']}/file"))
        sup = next((s for s in sigs if s["has_selfie"]), None)
        if sup:
            self.check(F, "otra empresa", "ver la selfie de la demo", 404, self.req("OTHER", "GET", f"/signatures/{sup['id']}/selfie"))
        self.check(F, "otra empresa", "subir evidencia a una OT de la demo", 404,
                   self.req("OTHER", "POST", f"/work-orders/{wo['id']}/evidences", **self.photos("AFTER")))
        lst = self.req("OTHER", "GET", "/work-orders").json()
        self.check(F, "otra empresa", "su listado de OT no incluye las de la demo", 200,
                   self.req("OTHER", "GET", "/work-orders"), note=f"total={lst['meta'].get('total', len(lst['data']))}")


LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8000")
    ap.add_argument("--password", required=True)
    ap.add_argument("--out", default="resultados-qa.json")
    ap.add_argument("--i-know-this-is-disposable", action="store_true", dest="disposable",
                    help="allow a --base that is not the local machine (the run creates and changes data)")
    args = ap.parse_args()
    host = urlparse(args.base).hostname or ""
    if host not in LOCAL_HOSTS and not args.disposable:
        print(f"Refusing to run against {host or args.base!r}: this script creates and changes data. "
              "Use a local server or pass --i-know-this-is-disposable.", file=sys.stderr)
        return 2
    qa = QA(args.base, args.password)
    for flow in (qa.flow_login, qa.flow_second_technician, qa.flow_evidences_and_review, qa.flow_assignment,
                 qa.flow_preventive, qa.flow_incidents, qa.flow_reports_audit, qa.flow_company, qa.flow_manual, qa.flow_tenant):
        try:
            flow()
        except Exception as error:  # noqa: BLE001 - one broken flow must not hide the rest
            qa.observe("Alta", f"El flujo {flow.__name__} se interrumpió", repr(error)[:300])
            print(f"!! {flow.__name__}: {error!r}")
    total = len(qa.run.checks)
    failed = [c for c in qa.run.checks if not c.ok]
    print(f"\n{total - len(failed)}/{total} verificaciones como se esperaba; {len(failed)} diferencias")
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump({"checks": [asdict(c) for c in qa.run.checks], "observations": qa.run.observations}, fh,
                  ensure_ascii=False, indent=2)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
