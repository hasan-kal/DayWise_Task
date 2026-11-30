## Day 6 – Docker Compose & Dependencies

**Context:** Document Approval Workflow

### Assumptions
- The application uses Node.js and Express.
- PostgreSQL stores documents, version history, and approval records.
- Docker Compose runs the application and database as separate services.

### Implementation
- Created a Dockerfile for the application.
- Configured app and PostgreSQL services in Docker Compose.
- Used environment variables for database configuration.
- Added a named volume for persistent database storage.
- Added a PostgreSQL health check using `pg_isready`.
- Configured `depends_on` with `condition: service_healthy` so the app waits for database readiness.

### Failure Case
If PostgreSQL is unavailable or fails its health check, the application service will not start through the configured dependency condition.

### Testing
- Verified Docker Compose configuration.
- Started the application and database containers.
- Checked application health and database connectivity.
- Created a document and verified its presence.
- Restarted the containers and checked that the document persisted in the named volume.

### Conclusion
Docker Compose successfully orchestrates the application and database, manages dependency readiness, and preserves database data across container restarts.