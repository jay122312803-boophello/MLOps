from fastapi import APIRouter
from .assets import router as assets_router
from .targets import router as targets_router
from .evals import router as evals_router
from .parse_runs import router as parse_runs_router
from .sandboxes import router as sandboxes_router
from .diagnostics import router as diagnostics_router

router = APIRouter()

router.include_router(assets_router, tags=["Assets"])
router.include_router(targets_router, tags=["Targets"])
router.include_router(evals_router, tags=["Evals"])
router.include_router(parse_runs_router, tags=["Parse Runs"])
router.include_router(sandboxes_router, tags=["Sandboxes"])
router.include_router(diagnostics_router, tags=["Diagnostics"])
