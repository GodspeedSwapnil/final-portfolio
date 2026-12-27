from fastapi import APIRouter, Request

from ..resume import Resume

router = APIRouter()


@router.get("/api/resume")
async def resume(request: Request) -> Resume:
    return request.app.state.resume
