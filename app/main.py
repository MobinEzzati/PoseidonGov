from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.routers import companies, fleet, health, memo


@asynccontextmanager
async def lifespan(app: FastAPI):
    from ml.recompete_model import _load
    _load()
    yield


app = FastAPI(title="PoseidonGov API", lifespan=lifespan)

app.include_router(health.router)
app.include_router(companies.router)
app.include_router(fleet.router)
app.include_router(memo.router)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
