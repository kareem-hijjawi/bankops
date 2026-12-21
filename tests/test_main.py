
import pytest
from fastapi.testclient import TestClient

from app.main import app

# Create a test client to send HTTP requests to FastAPI.
client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def run_startup():
    # Entering the client runs the startup event, which creates the tables.
    with client:
        yield


def test_root():
    # Verify that the application responds successfully.
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["message"] == "Welcome to BankOps Banking API"


def test_health():
    # Verify that the API and PostgreSQL are available.
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["database"] == "connected"


def test_banking_workflow():
    # Initialize the sample customer account.
    response = client.post("/accounts/initialize")
    assert response.status_code == 200

    # Retrieve the account.
    response = client.get("/accounts/1")
    assert response.status_code == 200

    # Deposit money.
    response = client.post(
        "/accounts/1/deposit",
        json={"amount": 100},
    )
    assert response.status_code == 200

    # Withdraw money.
    response = client.post(
        "/accounts/1/withdraw",
        json={"amount": 50},
    )
    assert response.status_code == 200

    # Verify transaction history.
    response = client.get("/accounts/1/transactions")
    assert response.status_code == 200
    assert len(response.json()) >= 2


def test_invalid_deposit():
    # Negative deposits must be rejected.
    response = client.post(
        "/accounts/1/deposit",
        json={"amount": -100},
    )

    assert response.status_code == 400


def test_insufficient_balance():
    # Attempting to withdraw more than the available balance must fail.
    response = client.post(
        "/accounts/1/withdraw",
        json={"amount": 999999999},
    )

    assert response.status_code == 400
