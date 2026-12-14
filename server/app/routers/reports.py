from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import viewer
from ..models import User, utcnow
from ..schemas import ROIRequest
from ..services import compute_roi, csv_response, data_mode, report_rows, report_summary, roi_assumptions

router = APIRouter(prefix="/reports", tags=["reports"])

KINDS = {"machines", "maintenance", "alerts", "readings"}


def _range(days: int) -> tuple[datetime, datetime]:
    to = utcnow()
    return to - timedelta(days=days), to


@router.get("/summary")
def summary(days: int = Query(default=30, ge=1, le=365), db: Session = Depends(get_db),
            _: User = Depends(viewer)):
    date_from, date_to = _range(days)
    payload = report_summary(db, date_from, date_to)
    payload["days"] = days
    payload["data_mode"] = data_mode(db)
    payload["roi_assumptions"] = roi_assumptions(db)
    return payload


@router.get("/export")
def export(kind: str = Query(default="machines"), days: int = Query(default=30, ge=1, le=365),
           db: Session = Depends(get_db), _: User = Depends(viewer)):
    if kind not in KINDS:
        kind = "machines"
    date_from, date_to = _range(days)
    rows = report_rows(db, date_from, date_to, kind)
    body, filename = csv_response(rows, f"mantis-{kind}-{date_to.strftime('%Y%m%d')}.csv")
    return Response(
        content=body,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Data-Mode": data_mode(db),
            "X-Rows": str(len(rows)),
        },
    )


@router.get("/roi")
def roi_get(db: Session = Depends(get_db), _: User = Depends(viewer)):
    assumptions = roi_assumptions(db)
    return {"assumptions": assumptions, "projection": compute_roi(assumptions)}


@router.post("/roi")
def roi_calculate(payload: ROIRequest, _: User = Depends(viewer)):
    return compute_roi(payload.model_dump())
