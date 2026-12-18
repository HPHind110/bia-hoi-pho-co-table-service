"""Điểm khởi động ứng dụng FastAPI — Hệ thống quản lý phục vụ bàn nhà hàng bia hơi (B1 Backend).

Chạy:  uvicorn app.main:app --host 0.0.0.0 --port 8000
Tài liệu API tương tác: http://<host>:8000/docs
"""
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import config
from app.api.routes import router
from app.db.database import init_db
from app.errors import AppError

log = logging.getLogger("b1")

_FIELD_VI = {"missing": "thiếu trường bắt buộc", "greater_than": "phải lớn hơn",
             "greater_than_equal": "phải lớn hơn hoặc bằng", "int_type": "phải là số nguyên",
             "bool_type": "phải là true/false", "literal_error": "giá trị không thuộc miền cho phép"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    created = init_db()
    mode = os.environ.get("APP_MODE", "PRODUCTION").upper()
    if created and mode in {"DEMO", "DEVELOPMENT"} and os.environ.get("SEED_ON_START", "1") == "1":
        from scripts.seed import seed  # dữ liệu mẫu: tài khoản demo, 25 bàn, thực đơn
        seed()
        log.warning("Đã tạo database mới và dữ liệu mẫu tại %s", config.DB_PATH)
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="Restaurant Table Service API (B1)",
        description="Hệ thống quản lý phục vụ bàn nhà hàng bia hơi — UC-01..UC-14 theo API_Contract.md",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ORIGINS,
        allow_credentials=False,  # dùng Bearer token, không dùng cookie
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    # ---- Chuẩn hóa lỗi theo hợp đồng: {"error_code", "message"} ----
    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError):
        return JSONResponse(status_code=exc.status,
                            content={"error_code": exc.error_code, "message": exc.message})

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        # FastAPI mặc định 422 -> chuẩn hóa về 400 (API Contract mục 2)
        parts = []
        for e in exc.errors()[:5]:
            loc = ".".join(str(x) for x in e.get("loc", []) if x not in ("body", "query", "path"))
            msg = _FIELD_VI.get(e.get("type", ""), e.get("msg", ""))
            parts.append(f"{loc}: {msg}" if loc else msg)
        return JSONResponse(status_code=400, content={
            "error_code": "VALIDATION_ERROR",
            "message": "Dữ liệu không hợp lệ — " + "; ".join(parts),
        })

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException):
        code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 400: "VALIDATION_ERROR"}.get(exc.status_code, "HTTP_ERROR")
        msg = "Không tìm thấy đường dẫn" if exc.status_code == 404 else str(exc.detail)
        return JSONResponse(status_code=exc.status_code, content={"error_code": code, "message": msg})

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):
        log.exception("Lỗi không xử lý tại %s %s", request.method, request.url.path)  # không trả stack trace
        return JSONResponse(status_code=500, content={"error_code": "INTERNAL_ERROR",
                                                      "message": "Lỗi hệ thống, vui lòng thử lại"})

    @app.get("/api/health", tags=["Hệ thống"], summary="Kiểm tra máy chủ đang chạy (công khai, ngoài hợp đồng)")
    def health():
        return {"data": {"status": "ok"}, "message": "Thành công"}

    app.include_router(router)

    # (Tùy chọn) phục vụ Frontend tĩnh của B2 cùng origin
    if config.FRONTEND_DIR and os.path.isdir(config.FRONTEND_DIR):
        from fastapi.staticfiles import StaticFiles
        app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")

    return app


app = create_app()
