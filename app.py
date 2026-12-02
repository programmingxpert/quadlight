import sqlite3

import streamlit as st

from university import EXAMPLE, execute, plan


st.set_page_config(page_title="Quadlight · University intelligence", layout="centered")
st.title("Quadlight")
st.caption("Explore student attendance and outstanding fees.")
with st.form("question"):
    question = st.text_input("Ask a question", value=EXAMPLE, max_chars=500)
    submitted = st.form_submit_button("Run question", type="primary")

if submitted:
    try:
        query = plan(question)
        rows = execute(query)
    except ValueError as error:
        st.warning(str(error))
    except sqlite3.Error as error:
        st.error(f"Could not read the university database. Check UNIVERSITY_DB_PATH. SQLite reported {error}.")
    else:
        count = rows[0]["student_count"] if query.count_only else len(rows)
        st.metric("Matching students", count)
        if rows and not query.count_only:
            st.dataframe(rows, hide_index=True)
        with st.expander("Inspect query"):
            st.code(query.sql, language="sql")
            st.json(query.parameters)
