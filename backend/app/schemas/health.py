from pydantic import BaseModel

class HealthResponse(BaseModel):
    status: str
    bank_count: int

