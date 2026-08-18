# Plan de Desarrollo Backend
# SmartMaintenance Lite
**Stack:** FastAPI + PostgreSQL + SQLAlchemy 2.0 + Alembic + Pydantic v2 + JWT + Pytest

Instala paquetes en el entorno local - venv/Scripts/activate

---

# Filosofía del proyecto

Todo el desarrollo seguirá una metodología **Test Driven Development (TDD)**.

El ciclo obligatorio para cada funcionalidad será:

1. Definir la historia de usuario.
2. Diseñar el endpoint.
3. Crear los modelos Pydantic.
4. Crear las pruebas unitarias.
5. Ejecutar pruebas.
6. Desarrollar la funcionalidad.
7. Ejecutar nuevamente las pruebas.
8. Si alguna prueba falla:
   - identificar el problema.
   - corregir el código.
   - volver a ejecutar todas las pruebas.
9. Documentar el endpoint.
10. Integrar con Swagger/OpenAPI.

Ninguna funcionalidad podrá darse por terminada si existe al menos un test fallando.

---

# Estándares del proyecto

## Lenguaje

Python 3.13

---

## Framework

FastAPI

---

## ORM

SQLAlchemy 2.0

---

## Validaciones

Pydantic V2

---

## Migraciones

Alembic

---

## Base de datos

PostgreSQL

---

## Testing

Pytest

pytest-asyncio

httpx

pytest-cov

---

## Calidad

ruff

black

isort

mypy

pre-commit

---

# Principios de desarrollo

## Tipado estricto

Todo deberá utilizar tipado.

Ejemplo

```python
def create_user(
    user: UserCreate,
    session: AsyncSession
) -> UserResponse:
```

Nunca utilizar

```python
dict
list
Any
```

excepto cuando realmente sea necesario.

---

## Documentación obligatoria

Cada función deberá contener Docstring.

Ejemplo

```python
async def create_company(
    company: CompanyCreate,
    session: AsyncSession
) -> CompanyResponse:
    """
    Crea una nueva empresa.

    Args:
        company:
            Información de la empresa.

        session:
            Sesión de base de datos.

    Returns:
        Empresa creada.
    """
```

Todas las clases también deberán documentarse.

---

## Principio SOLID

Todos los módulos deberán cumplir SOLID.

No mezclar:

- lógica
- acceso a datos
- autenticación
- validaciones

---

## Arquitectura por capas

```
API

↓

Router

↓

Service

↓

Repository

↓

Database
```

Nunca acceder desde Router directamente a la base de datos.

---

# Estructura del proyecto

```
app/

    api/

        auth/

        users/

        companies/

        roles/

        permissions/

        categories/

        equipments/

        maintenance/

        calendar/

        work_orders/

        incidents/

        evidences/

        signatures/

        reports/

    core/

        config.py

        security.py

        dependencies.py

        exceptions.py

    database/

        session.py

        base.py

    models/

    schemas/

    repositories/

    services/

    tests/

    utils/

    migrations/
```

---

# Roles del sistema

Los siguientes roles son creados automáticamente al registrar una empresa:

- OWNER
- ADMIN
- WORKSHOP_MANAGER
- SUPERVISOR
- FIELD_TECHNICIAN
- EXTERNAL_CLIENT

El usuario propietario recibe automáticamente:

- OWNER
- ADMIN

---

# Administración de permisos

Cada rol podrá poseer permisos por módulo.

Cada permiso podrá habilitar:

- Lectura
- Escritura
- Eliminación
- Aprobación

Los permisos serán completamente administrables por el OWNER y el ADMIN mediante la relación `roles_permisos`. :contentReference[oaicite:0]{index=0}

---

# Módulos del sistema

## 1. Authentication

Endpoints

- Registro
- Login
- Refresh Token
- Logout
- Perfil

Tests

- Registro correcto
- Correo duplicado
- Contraseña inválida
- Login exitoso
- Login fallido
- Refresh Token
- Token expirado

---

## 2. Empresas

Endpoints

- Crear empresa
- Editar empresa
- Obtener empresa
- Cambiar logo

Tests

- Crear empresa
- NIT repetido
- Actualizar datos
- Empresa inexistente

---

## 3. Usuarios

Endpoints

CRUD completo

Tests

- Crear usuario
- Editar usuario
- Eliminar usuario
- Desactivar usuario
- Cambiar contraseña
- Listar usuarios

Validaciones

- correo único
- empresa válida
- contraseña segura

---

## 4. Roles

Endpoints

CRUD

Tests

- Crear rol
- Editar rol
- Eliminar rol
- Asignar permisos
- Obtener permisos

Validaciones

No eliminar roles del sistema.

---

## 5. Permisos

Endpoints

- Obtener permisos

- Asignar permisos

Tests

- lectura

- escritura

- eliminar

- aprobar

---

## 6. Categorías

CRUD

Tests

- Crear
- Editar
- Eliminar
- Duplicados

---

## 7. Equipos

CRUD

Tests

- Crear
- Actualizar
- Eliminar
- Historial
- Cambio estado
- Cambio criticidad

Validaciones

Código único por empresa.

---

## 8. Fichas Técnicas

CRUD

Tests

- Crear ficha

- Actualizar

- Obtener

---

## 9. Tipos de mantenimiento

CRUD

Tests

- Crear

- Editar

- Eliminar

---

## 10. Planes de mantenimiento

CRUD

Tests

- Crear

- Programar

- Desactivar

- Cambiar frecuencia

---

## 11. Calendario

Endpoints

- Generar calendario

- Consultar

- Actualizar estado

Tests

- Programación correcta

- Estado vencido

- Estado completado

---

## 12. Órdenes de trabajo

CRUD

Tests

- Crear

- Asignar técnico

- Cambiar estado

- Cerrar

- Cancelar

Validaciones

Estados válidos.

---

## 13. Actividades

CRUD

Tests

- Crear

- Completar

- Editar

---

## 14. Evidencias

Endpoints

- Subir imagen

- Eliminar

- Descargar

Tests

- Imagen válida

- Imagen inexistente

---

## 15. Firmas digitales

Endpoints

- Registrar firma

- Consultar firmas

Tests

- Firma técnico

- Firma supervisor

- Firma cliente

---

## 16. Incidencias

CRUD

Tests

- Crear

- Cambiar estado

- Cerrar

---

## 17. Reportes

Endpoints

- PDF

- Excel

- Dashboard

Tests

- Generación PDF

- Excel

- Estadísticas

---

## 18. Auditoría

Automática

Registrar

- INSERT

- UPDATE

- DELETE

- LOGIN

- LOGOUT

No existirá endpoint para escribir auditoría.

Solo lectura.

---

# Autorización

Cada endpoint deberá validar:

✅ Usuario autenticado

✅ Empresa del usuario

✅ Rol

✅ Permiso

Ejemplo

```
Usuario

↓

JWT válido

↓

Empresa activa

↓

Rol asignado

↓

Permiso del módulo

↓

Acción permitida
```

Nunca se confiará únicamente en el frontend para controlar permisos.

---

# Convenciones de código

Todos los endpoints

```
async
```

Todos los servicios

```
async
```

Todos los repositorios

```
async
```

---

# Convenciones HTTP

GET

Sin efectos secundarios.

POST

Crear.

PUT

Actualizar completamente.

PATCH

Actualizar parcialmente.

DELETE

Eliminar lógico.

---

# Respuestas

Siempre utilizar modelos Pydantic.

Nunca devolver

```
dict
```

Nunca devolver

```
JSONResponse
```

salvo manejo específico de errores.

---

# Manejo de errores

Errores personalizados

```
400

401

403

404

409

422

500
```

Nunca devolver mensajes internos de PostgreSQL.

---

# Cobertura mínima

Objetivo

```
95%
```

Cobertura mínima por módulo

```
90%
```

Si disminuye

No se puede hacer merge.

---

# Pipeline obligatorio

Cada Pull Request ejecutará:

```
Black

↓

Isort

↓

Ruff

↓

MyPy

↓

Pytest

↓

Coverage

↓

Build Docker
```

Si falla cualquiera de ellos

El Pull Request será rechazado.

---

# Orden de desarrollo recomendado

## Sprint 1

- Configuración del proyecto
- Docker
- PostgreSQL
- SQLAlchemy
- Alembic
- Configuración
- Logging
- Autenticación JWT
- Registro
- Login
- Tests

---

## Sprint 2

- Empresas
- Usuarios
- Roles
- Permisos
- Middleware de autorización
- Auditoría

---

## Sprint 3

- Categorías
- Equipos
- Fichas técnicas

---

## Sprint 4

- Planes de mantenimiento
- Calendario
- Tipos de mantenimiento

---

## Sprint 5

- Órdenes de trabajo
- Actividades
- Evidencias
- Firmas digitales

---

## Sprint 6

- Incidencias
- Reportes
- Exportación PDF/Excel
- Optimización
- Cobertura >95%
- Documentación final
- Preparación para despliegue

---

# Criterios de Definition of Done (DoD)

Una funcionalidad se considerará terminada únicamente si cumple todos los siguientes criterios:

- Historia de usuario implementada.
- Modelos SQLAlchemy creados o actualizados.
- Esquemas Pydantic definidos con tipado estricto.
- Repositorio implementado.
- Servicio implementado.
- Endpoint desarrollado.
- Dependencias de autenticación y autorización aplicadas.
- Validaciones de negocio implementadas.
- Docstrings completos en funciones, clases y métodos.
- Pruebas unitarias desarrolladas.
- Cobertura de pruebas del módulo ≥ 90%.
- Todas las pruebas unitarias exitosas.
- Sin errores de Ruff, Black, Isort o MyPy.
- Endpoint visible y documentado automáticamente en Swagger/OpenAPI.
- Código revisado y aprobado para integración.