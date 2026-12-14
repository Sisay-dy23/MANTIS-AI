"""Pydantic request contracts. Every field is validated before it reaches the database."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Role = Literal["admin", "manager", "engineer", "technician", "analyst"]


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=128)


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=10, max_length=128)
    role: Role
    factory_id: int | None = None


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Role | None = None
    factory_id: int | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=10, max_length=128)


class FactoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=16)
    city: str = Field(min_length=2, max_length=80)
    size_class: Literal["small", "medium", "large"] = "medium"


class Limits(BaseModel):
    warn: float
    crit: float

    @field_validator("crit")
    @classmethod
    def crit_above_warn(cls, v: float, info):
        warn = info.data.get("warn")
        if warn is not None and v <= warn:
            raise ValueError("critical limit must be greater than warning limit")
        return v


class MachineCreate(BaseModel):
    tag: str = Field(min_length=3, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=2, max_length=60)
    factory_id: int
    line: str = "Main"
    manufacturer: str = "—"
    model: str = "—"
    serial_number: str = "—"
    installed_at: datetime
    criticality: int = Field(default=3, ge=1, le=5)
    status: Literal["running", "idle", "maintenance", "fault", "offline"] = "running"
    limits: dict[str, Limits] = Field(default_factory=dict)


class MachineUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    category: str | None = None
    factory_id: int | None = None
    line: str | None = None
    status: Literal["running", "idle", "maintenance", "fault", "offline"] | None = None
    criticality: int | None = Field(default=None, ge=1, le=5)
    limits: dict[str, Limits] | None = None
    operating_hours: float | None = Field(default=None, ge=0)


class ReadingIn(BaseModel):
    machine_tag: str
    recorded_at: datetime | None = None
    vibration_mm_s: float = Field(ge=0, le=200)
    temperature_c: float = Field(ge=-40, le=400)
    pressure_bar: float = Field(ge=0, le=600)
    current_a: float = Field(ge=0, le=2000)
    rpm: float = Field(ge=0, le=30000)
    operating_hours: float | None = Field(default=None, ge=0)


class IngestBatch(BaseModel):
    readings: list[ReadingIn] = Field(min_length=1, max_length=1000)


class AlertAction(BaseModel):
    note: str = Field(default="", max_length=2000)


class TaskCreate(BaseModel):
    machine_id: int
    title: str = Field(min_length=3, max_length=160)
    task_type: Literal["preventive", "corrective", "inspection", "predictive"] = "preventive"
    priority: Literal["low", "medium", "high", "critical"] = "medium"
    assigned_to: int | None = None
    scheduled_for: datetime | None = None
    estimated_hours: float = Field(default=2, ge=0.25, le=240)
    estimated_cost: float = Field(default=0, ge=0)
    notes: str = Field(default="", max_length=4000)
    alert_id: int | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    priority: Literal["low", "medium", "high", "critical"] | None = None
    status: Literal["pending", "assigned", "in_progress", "completed", "overdue"] | None = None
    assigned_to: int | None = None
    scheduled_for: datetime | None = None
    estimated_hours: float | None = Field(default=None, ge=0.25, le=240)
    actual_hours: float | None = Field(default=None, ge=0, le=1000)
    estimated_cost: float | None = Field(default=None, ge=0)
    actual_cost: float | None = Field(default=None, ge=0)
    findings: str | None = Field(default=None, max_length=4000)
    notes: str | None = Field(default=None, max_length=4000)
    parts_replaced: list[dict[str, Any]] | None = None


class SettingsUpdate(BaseModel):
    data_mode: Literal["demo", "live"] | None = None
    roi_assumptions: dict[str, float] | None = None
    alert_thresholds: dict[str, float] | None = None
    demo_autoplay: bool | None = None


class AssistantQuery(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    machine_id: int | None = None


class ROIRequest(BaseModel):
    machines: int = Field(ge=1, le=100000, default=24)
    downtime_cost_per_hour: float = Field(ge=0, default=45000)
    failure_events_per_machine_year: float = Field(ge=0, le=50, default=2.4)
    unplanned_repair_hours: float = Field(ge=0, default=18)
    planned_repair_hours: float = Field(ge=0, default=6)
    avoidable_share: float = Field(ge=0, le=1, default=0.35,
                                   description="Share of failures detectable early enough to convert to planned work")
    platform_cost_per_machine_month: float = Field(ge=0, default=1500)
    currency: str = "ETB"


class DeviceKeyCreate(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    factory_id: int


class ReportQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")
    date_from: datetime | None = None
    date_to: datetime | None = None
