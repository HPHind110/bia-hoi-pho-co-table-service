"""Envelope thành công: {"data": ..., "message": "..."} (API Contract mục 1)."""
from fastapi.responses import JSONResponse


def ok(data, message: str = "Thành công", status: int = 200) -> JSONResponse:
    return JSONResponse(status_code=status, content={"data": data, "message": message})
