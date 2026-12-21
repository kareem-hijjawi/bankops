
import os
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from prometheus_fastapi_instrumentator import Instrumentator
from pydantic import BaseModel, ConfigDict
from sqlalchemy import (
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    create_engine,
    text,
)
from sqlalchemy.orm import Session, declarative_base, sessionmaker

# Read the database connection string from an environment variable.
# The fallback is useful when running locally with PostgreSQL.
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://bankuser:bankpass@localhost:5432/bankdb",
)

# Create the SQLAlchemy database engine.
# It manages connections between Python and PostgreSQL.
engine = create_engine(DATABASE_URL)

# Create a session factory for database operations.
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

# Base class used to define database tables.
Base = declarative_base()


# DATABASE MODELS

# Represents the accounts table in PostgreSQL.
class Account(Base):
    __tablename__ = "accounts"

    id = Column(Integer, primary_key=True, index=True)
    customer = Column(String, nullable=False)
    balance = Column(Float, default=0.0)
    currency = Column(String, default="JOD")


# Represents the transactions table.
class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(Integer, ForeignKey("accounts.id"))
    transaction_type = Column(String, nullable=False)
    amount = Column(Float, nullable=False)


# PYDANTIC SCHEMAS

# Validate the information received from API requests.
class TransactionRequest(BaseModel):
    amount: float


class AccountResponse(BaseModel):
    id: int
    customer: str
    balance: float
    currency: str

    model_config = ConfigDict(from_attributes=True)


# Initialize FastAPI.
app = FastAPI(title="BankOps Banking API")


# DATABASE SESSION

# Provides a database session to API endpoints.
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Reusable database dependency.
# Annotated avoids Ruff's B008 warning on Depends().
DBSession = Annotated[Session, Depends(get_db)]


# Create database tables when the application starts.
@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)


# ROOT ENDPOINT
@app.get("/")
def root():
    return {"message": "Welcome to BankOps Banking API"}


# HEALTH CHECK
@app.get("/health")
def health(db: DBSession):
    # Check whether PostgreSQL is reachable.
    db.execute(text("SELECT 1"))
    return {"status": "healthy", "database": "connected"}


# CREATE A DEFAULT ACCOUNT IF IT DOES NOT EXIST.
@app.post("/accounts/initialize")
def initialize_account(db: DBSession):
    account = db.query(Account).filter(Account.id == 1).first()

    if account:
        return {"message": "Account already exists"}

    account = Account(
        id=1,
        customer="John",
        balance=2500.00,
        currency="JOD",
    )

    db.add(account)
    db.commit()

    return {"message": "Account created successfully"}


# GET ACCOUNT INFORMATION.
@app.get("/accounts/{account_id}", response_model=AccountResponse)
def get_account(account_id: int, db: DBSession):
    account = db.query(Account).filter(
        Account.id == account_id
    ).first()

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    return account


# DEPOSIT MONEY.
@app.post("/accounts/{account_id}/deposit")
def deposit(
    account_id: int,
    request: TransactionRequest,
    db: DBSession,
):
    if request.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")

    account = (
        db.query(Account)
        .filter(Account.id == account_id)
        .with_for_update()
        .first()
    )

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    account.balance += request.amount

    transaction = Transaction(
        account_id=account_id,
        transaction_type="deposit",
        amount=request.amount,
    )

    db.add(transaction)
    db.commit()

    return {
        "message": "Deposit successful",
        "new_balance": account.balance,
    }


# WITHDRAW MONEY.
@app.post("/accounts/{account_id}/withdraw")
def withdraw(
    account_id: int,
    request: TransactionRequest,
    db: DBSession,
):
    if request.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")

    account = (
        db.query(Account)
        .filter(Account.id == account_id)
        .with_for_update()
        .first()
    )

    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if account.balance < request.amount:
        raise HTTPException(status_code=400, detail="Insufficient balance")

    account.balance -= request.amount

    transaction = Transaction(
        account_id=account_id,
        transaction_type="withdrawal",
        amount=request.amount,
    )

    db.add(transaction)
    db.commit()

    return {
        "message": "Withdrawal successful",
        "new_balance": account.balance,
    }


# VIEW TRANSACTION HISTORY.
@app.get("/accounts/{account_id}/transactions")
def get_transactions(account_id: int, db: DBSession):
    transactions = (
        db.query(Transaction)
        .filter(Transaction.account_id == account_id)
        .all()
    )

    return transactions

# Instrument FastAPI and expose application metrics for Prometheus.
Instrumentator().instrument(app).expose(app, endpoint="/metrics")
