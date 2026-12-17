"""Chạy máy chủ: python run.py  (mặc định 0.0.0.0:8000; đổi bằng biến HOST/PORT)."""
import os

import uvicorn

if __name__ == "__main__":
    uvicorn.run("app.main:app", host=os.environ.get("HOST", "0.0.0.0"),
                port=int(os.environ.get("PORT", "8000")), reload=False)
