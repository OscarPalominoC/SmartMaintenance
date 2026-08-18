"""Test process configuration before application modules are imported."""

import os

os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_smartmaintenance.db"
