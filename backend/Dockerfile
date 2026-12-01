# Build from backend/: docker build -t iehl-backend . Run: docker run --rm -p 8000:8000 -e LLM_PROVIDER -e LLM_API_KEY -e LLM_MODEL -e LLM_BASE_URL iehl-backend

# Base image and environment
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

# Working directory and dependencies
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Application code and non-root user
COPY app ./app
RUN useradd --create-home --uid 10001 appuser
USER appuser

# Network and startup
EXPOSE 8000
CMD ["uvicorn", "--factory", "app.main:create_app_from_env", "--host", "0.0.0.0", "--port", "8000"]
