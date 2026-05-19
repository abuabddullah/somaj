import os
import random

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

load_dotenv()

app = FastAPI()

class ModerationRequest(BaseModel):
    text: str

class ModerationResponse(BaseModel):
    status: str

@app.post('/moderate', response_model=ModerationResponse)
async def moderate(payload: ModerationRequest):
    if not payload.text:
        raise HTTPException(status_code=400, detail='text is required')

    status = 'safe' if random.random() >= 0.5 else 'flagged'
    return {'status': status}

if __name__ == '__main__':
    import uvicorn

    port = int(os.getenv('PORT', '5000'))
    uvicorn.run(app, host='0.0.0.0', port=port)
