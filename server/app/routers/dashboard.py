from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import viewer
from ..models import User
from ..services import dashboard_payload

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("")
def executive_dashboard(db: Session = Depends(get_db), _: User = Depends(viewer)):
    return dashboard_payload(db)
