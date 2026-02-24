from google.cloud import bigquery

_client = None


def get_client(project: str) -> bigquery.Client:
    global _client
    if _client is None:
        _client = bigquery.Client(project=project)
    return _client


def fetch_admission_type(client: bigquery.Client, hadm_id: int) -> str:
    rows = list(client.query(f"""
        SELECT admission_type, admission_location
        FROM `physionet-data.mimiciv_3_1_hosp.admissions`
        WHERE hadm_id = {hadm_id} LIMIT 1
    """).result())
    if not rows:
        return "Unknown"
    r = rows[0]
    return f"{r.admission_type or '?'} via {r.admission_location or '?'}"


def fetch_labs(client: bigquery.Client, hadm_id: int, xray_date: str) -> list[dict]:
    def _query(interval_clause):
        return [dict(r) for r in client.query(f"""
            SELECT di.label AS test_name, le.charttime, le.valuenum,
                   le.valueuom AS unit, le.flag
            FROM `physionet-data.mimiciv_3_1_hosp.labevents` le
            JOIN `physionet-data.mimiciv_3_1_hosp.d_labitems` di ON le.itemid = di.itemid
            WHERE le.hadm_id = {hadm_id}
              AND le.charttime BETWEEN {interval_clause} AND CAST('{xray_date}' AS DATETIME)
              AND le.valuenum IS NOT NULL
            ORDER BY le.charttime ASC
        """).result()]

    rows = _query(f"DATETIME_SUB(CAST('{xray_date}' AS DATETIME), INTERVAL 48 HOUR)")
    if not rows:
        rows = _query(
            f"(SELECT admittime FROM `physionet-data.mimiciv_3_1_hosp.admissions` "
            f"WHERE hadm_id = {hadm_id} LIMIT 1)"
        )
    return rows


def compress_labs(rows: list[dict]) -> list[str]:
    history: dict[str, list] = {}
    for r in rows:
        history.setdefault(r["test_name"], []).append(r)

    lines = []
    for name in sorted(history.keys()):
        readings = history[name]
        if not any(r["flag"] and "abnormal" in str(r["flag"]).lower() for r in readings):
            continue
        values = [r["valuenum"] for r in readings if r["valuenum"] is not None]
        if not values:
            continue
        unit = next((r["unit"] for r in readings if r["unit"]), "") or ""
        val_str = " -> ".join(f"{v:.1f}" for v in values)
        lines.append(f"  {name}: {val_str} {unit} [!]")
    return lines


def fetch_vitals(client: bigquery.Client, subject_id: int, hadm_id: int, xray_date: str) -> list[str]:
    rows = list(client.query(f"""
        SELECT di.label AS vital_name, ce.valuenum, ce.valueuom AS unit,
               ce.warning, ce.charttime
        FROM `physionet-data.mimiciv_3_1_icu.chartevents` ce
        JOIN `physionet-data.mimiciv_3_1_icu.d_items` di ON ce.itemid = di.itemid
        WHERE ce.subject_id = {subject_id} AND ce.hadm_id = {hadm_id}
          AND ce.itemid IN (220277, 223761, 223762, 220045, 220210, 220179)
          AND ce.charttime BETWEEN
              DATETIME_SUB(CAST('{xray_date}' AS DATETIME), INTERVAL 48 HOUR)
              AND CAST('{xray_date}' AS DATETIME)
          AND ce.valuenum IS NOT NULL
        ORDER BY ce.charttime ASC
    """).result())
    latest = {}
    for r in rows:
        latest[r["vital_name"]] = dict(r)
    return [
        f"  {name}: {r['valuenum']:.1f} {r['unit'] or ''}"
        + (" [WARNING]" if r["warning"] else "")
        for name, r in latest.items()
    ]


def fetch_microbiology(client: bigquery.Client, subject_id: int, hadm_id: int, xray_date: str) -> list[str]:
    rows = list(client.query(f"""
        SELECT chartdate, spec_type_desc AS specimen, test_name,
               org_name AS organism, interpretation
        FROM `physionet-data.mimiciv_3_1_hosp.microbiologyevents`
        WHERE subject_id = {subject_id} AND hadm_id = {hadm_id}
          AND CAST(chartdate AS DATETIME) BETWEEN
              DATETIME_SUB(CAST('{xray_date}' AS DATETIME), INTERVAL 48 HOUR)
              AND CAST('{xray_date}' AS DATETIME)
        ORDER BY chartdate
    """).result())
    return [
        f"  {r['specimen']} - {r['test_name']}: {r['organism'] or 'no growth'}"
        + (f" ({r['interpretation']})" if r["interpretation"] else "")
        for r in rows
    ]
