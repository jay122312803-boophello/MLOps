from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List
from sqlalchemy import delete as sa_delete
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

from app.core.database import get_session
from app.models.domain import TargetConfig, EvalRun, TraceSnapshot, ParseRun
from app.schemas.domain import TargetConfigCreate, TargetConfigUpdate

router = APIRouter()

@router.post("/targets/", response_model=TargetConfig)
def create_target(body: TargetConfigCreate, session: Session = Depends(get_session)):
    target = TargetConfig(
        name=body.name,
        api_url=body.api_url,
        auth_token=body.auth_token,
        schema_mapping=body.schema_mapping,
    )
    session.add(target)
    session.commit()
    session.refresh(target)
    return target

@router.get("/targets/", response_model=List[TargetConfig])
def get_targets(session: Session = Depends(get_session)):
    return session.exec(select(TargetConfig)).all()

@router.put("/targets/{target_id}", response_model=TargetConfig)
def update_target(target_id: str, body: TargetConfigUpdate, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    target.name = body.name
    target.api_url = body.api_url
    target.auth_token = body.auth_token
    target.schema_mapping = body.schema_mapping
    session.add(target)
    session.commit()
    session.refresh(target)
    return target

@router.delete("/targets/{target_id}")
def delete_target(target_id: str, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    run_ids = session.exec(select(EvalRun.id).where(EvalRun.target_id == target_id)).all()
    if run_ids:
        session.exec(sa_delete(TraceSnapshot).where(TraceSnapshot.run_id.in_(run_ids)))
    session.exec(sa_delete(EvalRun).where(EvalRun.target_id == target_id))
    session.exec(sa_delete(ParseRun).where(ParseRun.target_id == target_id))
    session.delete(target)
    session.commit()
    return {"ok": True}

@router.post("/targets/{target_id}/ping")
def ping_target(target_id: str, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    parsed = urlparse(target.api_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(status_code=400, detail="invalid target api url")
    try:
        req = Request(target.api_url, method="HEAD")
        with urlopen(req, timeout=4) as resp:
            status_code = resp.getcode() or 200
    except HTTPError as exc:
        if exc.code in {405, 501}:
            try:
                req = Request(target.api_url, method="GET")
                with urlopen(req, timeout=4) as resp:
                    status_code = resp.getcode() or 200
            except Exception as err:
                raise HTTPException(status_code=502, detail=f"ping failed: {err}") from err
        else:
            raise HTTPException(status_code=502, detail=f"ping failed: {exc}") from exc
    except URLError as exc:
        raise HTTPException(status_code=502, detail=f"ping failed: {exc.reason}") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ping failed: {exc}") from exc
    return {"ok": True, "status_code": status_code}
