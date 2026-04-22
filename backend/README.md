# Simple Login Backend

This is a small Node.js backend for storing users and checking login details.

## What It Uses

- Express
- SQLite local database file
- bcrypt password hashing
- CORS

## Files

```text
backend/
  data/login.db       # created automatically
  database.js         # SQLite setup and queries
  server.js           # Express routes
  package.json
frontend/
  index.html
  styles.css
  script.js
```

## API

### Register

```http
POST /api/register
```

Body:

```json
{
  "username": "john",
  "fullName": "John Doe",
  "email": "john@example.com",
  "password": "Strong@123",
  "confirmPassword": "Strong@123",
  "role": "citizen"
}
```

`POST /api/signup` also works as the same route, so older frontend code still works.

### Login

```http
POST /api/login
```

Body:

```json
{
  "identifier": "john",
  "password": "Strong@123",
  "role": "citizen"
}
```

Authority users can log in with email or `employeeId`.

Username rules:

- lowercase only
- no spaces
- letters, numbers, and `_` only

Password rules:

- at least 8 characters
- at least 1 uppercase letter
- at least 1 number
- at least 1 special character

## Run

```bash
cd backend
npm install
npm start
```

Open:

```text
http://localhost:5000
```
