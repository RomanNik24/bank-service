import re
from .core import fail


def predicate(c, query):
    query = query.strip().lower().replace("ё", "е")
    if len(query) > 200:
        fail("Введите не более 200 символов")
    number = re.fullmatch(r"[№#]?\s*(\d+)", query)
    if number:
        value = int(number[1])
        return "id=%s", [value if value <= 2147483647 else -1]
    # PostgreSQL нормализует русские словоформы и экранирует лексемы.
    terms = c.execute(
        """select string_agg(quote_literal(term)||':*',' & ') query
        from unnest(tsvector_to_array(to_tsvector('russian',%s))) term""",
        (query,),
    ).fetchone()["query"]
    if not terms:
        return "false", []
    return "bank.words(data) @@ %s::tsquery", [terms]
