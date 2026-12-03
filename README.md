# Quadlight

**Quadlight is an Autonomous University Intelligence System** built for **YANTRIX 2026**, hosted by the Department of Computer Applications at Alliance University as part of its Department Day celebration. The team is Satyasundar Behera, Akilarason K B and Fabian Brice Rodrigues.

Ask a campus question in plain English, inspect the SQL behind the answer, then change a condition in the same conversation. For example, ask “How many BCA students still owe fees?”, follow with “Of those, how many are in semester 3?”, then ask “What about semester 4?” The results page shows the active filters and opens the matching student records.

[Team presentation](Quadlight%20Team%20Presentation.pptx) · [Hosted demo](https://quadlight.zeyuki.app)

## What to try

| Question or action | What Quadlight does |
| --- | --- |
| “Show the attendance percentage for every BCA student” | Automatically charts the returned attendance values. Select a band to inspect its students in the table. Asking for attendance and exam marks together produces a scatter plot when paired values are available. |
| “Which department is doing best?” | Asks which measure to use. Reply “attendance” to rank departments with supporting class counts. |
| “Do students with attendance below 75% score lower on exams?” | Pairs attendance and marks within each course, reports group sizes and explains the limits of an observational comparison. |
| Open **View matching students** and select a name | Opens the adviser brief with fee balance, course marks and an attendance recovery calculator. |
| Open **By course** under the attendance KPI | Filters a course roster by attendance, fees or distance from the target. Selecting a scatterplot point opens the corresponding brief. |
| “What’s due in the next 14 days?” | Separates overdue and upcoming balances. Select a date to inspect its accounts. |
| Ask about attendance policy or technical workshops next week | Returns cited policy passages or a clearly labelled **demo** event schedule with links to the original Alliance events. |

## System architecture

```mermaid
flowchart TD
    Browser["React + Vite interface"] -->|HTTPS| Edge["Cloudflare Worker with static assets"]
    Edge -->|HTML, CSS, JS| Browser
    Edge -->|/api/*| API["Python / FastAPI"]
    API --> Router["Question, prior filters and clarification history"]
    Router -->|Supported query| Tools["Python analysis tools"]
    Router -->|Open-ended question| Planner["DeepSeek planner"]
    Planner -->|SQL or tool choice| Tools
    Planner -->|Ambiguous request or missing data| Reply["Clarification or evidence gap"]
    Tools -->|Authorised SELECT| DB[("University SQLite")]
    Tools -->|Calendar lookup| Events[("Demo events SQLite")]
    Router --> Policy["Cited Alliance policy passages"]
    DB --> Check["Validate rows, counts and evidence"]
    Events --> Output["Stream agent activity and result"]
    Policy --> Output
    Reply --> Output
    Check --> Output
    Output --> Browser
```

The server supplies DeepSeek with the question, schema, campus date, policy passages and recent query context. SQLite executes the query locally to the backend. The agent restricts table reads and SQL functions, checks the returned values and can request one revision of a failed model-generated plan or query. React uses Apache ECharts for automatic answer charts and custom SVG and CSS for the dashboard and adviser views. The browser saves conversation history in its own storage and can chart previously saved results.

## Primary database

The repository includes the original YANTRIX SQLite snapshot in `data/university_intelligence.db`. The application opens it with `mode=ro` and enables `PRAGMA query_only`.

```mermaid
erDiagram
    students ||--o{ fee_payments : owes
    students ||--o{ enrollments : registers
    courses ||--o{ enrollments : includes
    students ||--o{ attendance : attends
    courses ||--o{ attendance : records
    students ||--o{ assessments : completes
    courses ||--o{ assessments : evaluates
    students {
        TEXT student_id PK
        TEXT full_name
        TEXT department
        INTEGER semester
        TEXT email
        INTEGER admission_year
    }
    courses {
        TEXT course_id PK
        TEXT course_name
        TEXT faculty_name
        TEXT department
    }
    enrollments {
        INTEGER enrollment_id PK
        TEXT student_id FK
        TEXT course_id FK
        TEXT academic_year
    }
    attendance {
        INTEGER attendance_id PK
        TEXT student_id FK
        TEXT course_id FK
        INTEGER classes_attended
        INTEGER total_classes
    }
    assessments {
        INTEGER assessment_id PK
        TEXT student_id FK
        TEXT course_id FK
        REAL internal_marks
        REAL exam_marks
        REAL assignment_score
    }
    fee_payments {
        INTEGER payment_id PK
        TEXT student_id FK
        REAL total_fees
        REAL amount_paid
        TEXT due_date
        TEXT payment_status
    }
```

For exam comparisons, aggregate attendance and assessments independently by **student ID and course ID** before joining. For an unpaid-fee cohort, aggregate each student’s assessed fees and payments before filtering on a positive balance.

| Secondary source | Contents |
| --- | --- |
| `alliance_policies.json` | Curated passages from Alliance’s attendance, evaluated answer script and anti-ragging policies, with official URLs. |
| `demo/calendar.db` | Independent SQLite fixture. Its `events` table stores simulated sessions, times and venues, plus links to the original Alliance events. The seed is in `demo/calendar.sql`. |

## Run locally

From the repository root, install the backend dependencies. Copy `.env.example` to `.env` and set `DEEPSEEK_API_KEY` to enable open-ended planning. Supported local tools work without a key.

```sh
python -m pip install -r requirements.txt
python -m uvicorn api:app --host 127.0.0.1 --port 8010 --reload
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite URL. API requests are proxied to port 8010. Set `UNIVERSITY_DB_PATH` to use another copy of the challenge database.

## Cloudflare deployment

Build the frontend, then deploy from `cloudflare/` using a Cloudflare account with access to the configured zone. Have Node.js, Python and uv 0.13.4 or later on the command path. The staging script copies the backend and its two SQLite snapshots into the Worker. Only `frontend/dist` is served as static content. Python dependencies are locked in `cloudflare/pylock.toml`.

```sh
npm ci --prefix frontend
npm run build --prefix frontend
cd cloudflare
uvx --from workers-py==1.17.9 pywrangler sync
npx wrangler@4.136.1 login
npx wrangler@4.136.1 deploy
npx wrangler@4.136.1 secret put DEEPSEEK_API_KEY
```

The Worker’s custom domain is `quadlight.zeyuki.app`. Keep the DeepSeek key in a Worker secret and in the ignored local `.env` during development. On subsequent deploys the secret persists. The public demo limits DeepSeek planning to approximately 30 calls per minute per Cloudflare location. Dashboard reads and built-in fee and calendar queries run independently of that quota.

## Verify a deployment

From the repository root, run the following check against either the hosted app or a local server. It compares the API and streamed follow-ups with independent SQL queries against the repository fixtures. It checks matching student IDs and balances, adviser marks and attendance, course review, fee deadlines and the demo calendar. The optional `--with-planner` flag also checks a live DeepSeek-generated query.

```sh
python scripts/check_deployment.py https://quadlight.zeyuki.app --with-planner
```
