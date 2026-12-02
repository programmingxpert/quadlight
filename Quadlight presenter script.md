# Quadlight presenter script

**Allow about 11–13 minutes, including the live demo.** Before presenting, open [Quadlight](https://quadlight.zeyuki.app) on Home in a separate browser window. Italics mark actions. The words in quotation marks are the spoken script.

## 1 · Quadlight — Fabian

“Hello, everyone. Our project is Quadlight, an Autonomous University Intelligence System built for YANTRIX 2026 at Alliance University. It helps university staff answer questions about students, attendance, marks and fees.”

“Today we’ll follow one example. We’ll start with an accounts question about unpaid fees in BCA. We’ll narrow the answer to one semester, open a student’s record, and use her attendance to work out how many classes she needs to reach 75 percent.”

## 2 · Meet the Quadlight team — all three

**Satyasundar:** “I’m Satyasundar Behera. I built the core agent, connected it to DeepSeek, and developed the interface and charts. I’ll explain how the system understands a question and gets an answer from the database.”

**Akilarason:** “I’m Akilarason K B. My area is SQL and data analysis. I’ll explain how we connect records from different tables and how the system keeps track of a group of students as the user asks follow-up questions.”

**Fabian:** “I’m Fabian Brice Rodrigues. My area is software testing and test automation. Later, I’ll show how we check the student list against the database and how we check the attendance calculation. First, I’ll show you what a staff member sees when they open Quadlight.”

## 3 · The home page — Fabian

*Point to the question box first, then to the attendance card.*

“This is the home page. At the top, a staff member can type a question in plain English. For example, someone in accounts can ask how many BCA students still owe fees. Quadlight opens the answer, and they can ask a follow-up about those students.”

“Below the question box is a summary of the university records. An adviser can open **By course** on the attendance card to see how students are doing in a particular course. **History** opens previous conversations saved in the same browser.”

## 4 · Finding students who need a follow-up — Fabian

“Once the adviser selects a course, they can choose an attendance target and see which students fall below it. Suppose they want to meet students who have low attendance and also owe fees. There’s a filter for that combination, so the adviser gets one list for the meeting.”

“There’s also a filter for students who could reach the target by attending the next five classes. That list is useful if the adviser wants to send a reminder while the student is still close to the target.”

## 5 · Course charts and fee deadlines — Fabian

*Point to the course chart on the left and the fee tracker on the right.*

“This chart shows attendance and exam marks for students in the selected course. Each dot represents one student. Selecting a dot opens that student’s brief, where the adviser can read their course records.”

“The fee tracker on the right is for accounts staff. It separates overdue payments from upcoming deadlines. Selecting a date shows the students who owe money on that date, their individual balances, and the total. Satya will explain how Quadlight gets the same records when someone asks a question in their own words.”

## 6 · How Quadlight answers a question — Satyasundar

“When someone submits a question, the backend receives the wording and the recent conversation. Sometimes it needs more detail. ‘Which department is doing best?’ could mean attendance or exam marks. Quadlight asks which measure the user means. If they reply ‘attendance’, it can rank departments using the classes attended and the classes held.”

“For open-ended questions, DeepSeek can propose a database query. The backend checks which tables and operations the query uses. SQLite runs it on a read-only copy of the supplied data, and the backend checks the result before displaying it. If a proposed query fails, the agent can use the error to try one correction.”

## 7 · The technology behind Quadlight — Satyasundar

“I used React and Vite to build the interface. React displays the results as tables and charts. It also handles interactions like selecting a student or changing an attendance target.”

“The backend is written in Python using FastAPI. It sends progress updates as it handles a question. Common requests, like narrowing a fee list by semester, use a Python function with a defined SQL query. DeepSeek helps plan questions that need a different query. Both routes read from SQLite. The app we’ll demonstrate runs on Cloudflare. Akil will explain what’s in the database and how the records fit together.”

## 8 · The data sources — Akilarason

“The main source is the SQLite database supplied for the competition. It has six tables covering students, courses, enrolments, attendance, assessments and fees. If we compare attendance with marks, we match both the student ID and the course ID. That way, Meera’s attendance in Python is compared with her Python exam mark.”

“We use two other sources for different questions. If someone asks about an attendance rule, Quadlight can show the relevant Alliance policy passage and a link to the document. Event questions use a separate demo calendar. Its dates and venues are sample data, and the entries link to the original university events.”

## 9 · Explaining a result — Akilarason

“Two questions about fees can sound similar and give different answers. ‘Which department has the most students who owe fees?’ asks us to count people. ‘Which department has the most unpaid fees?’ asks us to add up what they owe.”

“For both questions, we first calculate each student’s balance by subtracting payments from assessed fees. Then we group those balances by department. BCA has the largest number of students who owe fees, at 65. BSc Data Science has the largest amount outstanding, at about 30.4 lakh rupees. Showing the count and the amount lets the user see why the rankings differ.”

“For exam marks, the comparison is made within each course. We can describe a difference between attendance groups. The records alone can’t tell us what caused that difference.”

## 10 · How follow-up questions work — Akilarason

“A follow-up often leaves out details the user has already given. In our example, the first question sets two conditions. The student must be in BCA and must have an unpaid balance. Asking ‘Of those, how many are in semester three?’ adds a semester to those conditions.”

“If I then ask ‘What about semester four?’, only the semester should change. The results page shows the active filters so the user can see how Quadlight understood the question. I’ll run those three questions now.”

## 11 · Live demo — Akilarason

*Show slide 11, then switch to the browser on Home. Use the follow-up box below the result for the second and third questions. Give the panel a moment to see each result.*

| Click or type | Say |
| --- | --- |
| Enter **How many BCA students still owe fees?** Press **Enter**. | “The result is 65 students. This is the starting group across all semesters in BCA.” |
| Enter **Of those, how many are in semester 3?** Press **Enter**. | “The result is zero. In the supplied data, no student matches all three conditions. I’ll keep the same conversation and change the semester.” |
| Enter **What about semester 4?** Press **Enter**. Point to **Active filters** and the balance summary. | “Now we have ten students. The filters still show BCA and unpaid fees, and the semester is four. The total balance for these ten students is 4,11,250 rupees.” |
| Expand **View matching students**. Select **Meera Das**, ID **U0009**. | “This is the list behind the total. Each row shows a student and their outstanding balance. I’ll open Meera Das so we can see what an adviser would have available during a meeting.” |

## 12 · A student’s adviser brief — Akilarason and Fabian

*Keep the browser visible. Akilarason handles the clicks. Slide 12 contains a screenshot if needed.*

| Click or type | Say |
| --- | --- |
| Point to **Fee balance** and **Exam marks by course**. Scroll to **Python Programming**. | **Akilarason:** “Meera’s own balance is 31,250 rupees. The brief also shows her exam marks by course. In Python Programming, her exam mark is 56.5 and she has attended 19 of 35 classes. That’s about 54 percent attendance.” |
| Open **Attendance recovery calculator** for Python. Leave the target at **75%**. | **Akilarason:** “At a target of 75 percent, Quadlight says she needs to attend the next 29 classes. Fabian will explain how to check that number.” **Fabian:** “Each class she attends adds one to both numbers. After 28 more classes she would be at 47 out of 63, still below 75 percent. After 29, she reaches 48 out of 64, exactly 75 percent. That tells us 29 is the first point where she reaches the target.” |
| Enter **20** in **Classes left**. Point to the projected finish. | **Fabian:** “Now suppose just 20 classes remain. Even with full attendance from now on, Meera would finish at 39 out of 55, or 70.9 percent. The remaining timetable isn’t in the database. We entered 20 to see what would be possible in that situation.” |

## 13 · Checking the answer — Akilarason and Fabian

*Close the adviser brief. On the semester-four result, open **Agent activity**, then **Inspect SQL**.*

**Akilarason:** “Agent activity shows the steps Quadlight took. Inspect SQL shows the actual query and the filter values. Here you can see that it used the student and fee records, selected BCA and semester four, and kept students with a positive balance.”

**Fabian:** “To test the result, we run a separate query against the supplied database. Checking the count alone would miss a case where one student was left out and another was included. The automated check compares every student ID and balance. For this question, all ten records match, and their balances add up to the total we saw on screen. We can repeat that check after a change to the application.”

## 14 · Questions — Satyasundar

“That completes our demonstration. We started with a question about unpaid fees, narrowed it to one semester, and opened the records behind the answer. We also showed how an adviser can use those same records to discuss a specific student’s attendance.”

“Quadlight is live at **quadlight dot zeyuki dot app**. Thank you for your time. We’re happy to take questions about the implementation or try another question in the app.”

### If the panel asks to see DeepSeek generate a query

**Akilarason:** *Return Home and ask **How many students are enrolled in each semester across the entire university? Return semester then student count.** Open **Agent activity** and **Inspect SQL**.* “DeepSeek planned this query. SQLite grouped the student records by semester and counted the students in each group. The results are 101 in semester two, 86 in semester four and 63 in semester six.”

### Team preparation

**Akilarason:** Prepare your department fee report and save a sample result. Be ready to explain why you calculate each student’s balance before grouping by department.

**Fabian:** Prepare a browser test for the attendance calculator using the 28-class, 29-class and 20-classes-left cases on slide 12. Record the expected and observed results.

**Hosted system check:** Run this from the project root to compare the hosted answers with the supplied databases.

```sh
python scripts/check_deployment.py https://quadlight.zeyuki.app --with-planner
```
