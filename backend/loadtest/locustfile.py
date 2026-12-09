"""Load test of the common API reads and report generation (C-25).

Each simulated user logs in once as the owner of a random seeded company
(scripts/seed_load.py) and then browses: paged lists, the KPI dashboard, alerts, search,
the calendar and, rarely, generates a PDF report. Requests are grouped by route so the
percentiles are per endpoint, not per id or page.

Run (from backend/, against a seeded database; never production):
    $env:LOAD_PASSWORD="<owners' password>"
    locust -f loadtest/locustfile.py --host http://127.0.0.1:8000 --headless \
        -u 50 -r 5 -t 3m --csv loadtest/results/run --html loadtest/results/run.html

Targets (C-25 DoD): p95 <= 500 ms on common reads, <= 3 s on report generation.
"""

import os
import random

from locust import HttpUser, between, task

API = os.environ.get("LOAD_API_PREFIX", "/api/v1")
COMPANIES = int(os.environ.get("LOAD_COMPANIES", "100"))
PASSWORD = os.environ.get("LOAD_PASSWORD", "")


class TenantUser(HttpUser):
    """An owner browsing their tenant."""

    wait_time = between(0.5, 2.0)

    def on_start(self) -> None:
        if not PASSWORD:
            raise RuntimeError("Set LOAD_PASSWORD to the password given to scripts/seed_load.py")
        index = random.randint(1, COMPANIES)  # noqa: S311 - load distribution, not security
        res = self.client.post(
            f"{API}/auth/login",
            json={"email": f"owner@load-{index:03d}.example.com", "password": PASSWORD},
            name="POST /auth/login",
        )
        res.raise_for_status()
        self.client.headers["Authorization"] = f"Bearer {res.json()['access_token']}"

    def _page(self, path: str, pages: int = 3) -> None:
        number = random.randint(1, pages)  # noqa: S311
        self.client.get(f"{API}{path}", params={"page[number]": number, "page[size]": 25}, name=f"GET {path}")

    @task(6)
    def work_orders(self) -> None:
        self._page("/work-orders", pages=8)

    @task(4)
    def equipment(self) -> None:
        self._page("/equipment", pages=2)

    @task(4)
    def incidents(self) -> None:
        self._page("/incidents", pages=4)

    @task(5)
    def dashboard(self) -> None:
        self.client.get(f"{API}/reports/dashboard", name="GET /reports/dashboard")

    @task(2)
    def alerts(self) -> None:
        self.client.get(f"{API}/alerts", name="GET /alerts")

    @task(2)
    def calendar(self) -> None:
        self.client.get(f"{API}/maintenance/calendar", name="GET /maintenance/calendar")

    @task(2)
    def search(self) -> None:
        term = random.choice(["Equipo", "L0", "carga", "#1"])  # noqa: S311
        self.client.get(f"{API}/search", params={"q": term}, name="GET /search")

    @task(1)
    def audit(self) -> None:
        self._page("/audit", pages=1)

    @task(1)
    def report(self) -> None:
        self.client.post(
            f"{API}/reports",
            json={"type": "MAINTENANCE_REPORT", "format": "PDF"},
            name="POST /reports (PDF)",
        )
