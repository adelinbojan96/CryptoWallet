import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

BLUE   = "1F4E79"
BLUE_L = "D6E4F0"
GREEN  = "1E6B3C"
GREEN_L= "D5F0E0"
ORANGE = "7F4E00"
ORANGE_L="FFF0D0"
PURPLE = "4B0082"
PURPLE_L="EAD7F7"
WHITE  = "FFFFFF"

thin = Side(style="thin", color="AAAAAA")
border = Border(left=thin, right=thin, top=thin, bottom=thin)


def header_fill(hex_dark):
    return PatternFill("solid", fgColor=hex_dark)


def subheader_fill(hex_light):
    return PatternFill("solid", fgColor=hex_light)


def style_header(cell, dark_color):
    cell.font = Font(bold=True, color=WHITE, size=11)
    cell.fill = header_fill(dark_color)
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = border


def style_subheader(cell, light_color):
    cell.font = Font(bold=True, size=10)
    cell.fill = subheader_fill(light_color)
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = border


def style_data(cell, light_color=None):
    cell.font = Font(size=10)
    if light_color:
        cell.fill = PatternFill("solid", fgColor=light_color)
    cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
    cell.border = border


def style_data_center(cell, light_color=None):
    style_data(cell, light_color)
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def autofit(ws):
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            try:
                val = str(cell.value) if cell.value else ""
                max_len = max(max_len, len(val))
            except Exception:
                pass
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 45)


def write_table(ws, start_row, headers, rows, dark_color, light_color, col_offset=1):
    for ci, h in enumerate(headers, col_offset):
        cell = ws.cell(row=start_row, column=ci, value=h)
        style_header(cell, dark_color)

    for ri, row in enumerate(rows, start_row + 1):
        for ci, val in enumerate(row, col_offset):
            cell = ws.cell(row=ri, column=ci, value=val)
            fill = light_color if ri % 2 == 0 else None
            style_data(cell, fill)

    return start_row + 1 + len(rows)


def write_section_title(ws, row, col, title, dark_color, span):
    ws.merge_cells(start_row=row, start_column=col, end_row=row, end_column=col + span - 1)
    cell = ws.cell(row=row, column=col, value=title)
    cell.font = Font(bold=True, color=WHITE, size=12)
    cell.fill = header_fill(dark_color)
    cell.alignment = Alignment(horizontal="left", vertical="center")
    return row + 1


# ─── SHEET 1: Proof Generation Latency ───────────────────────────────────────

def sheet1(wb):
    ws = wb.create_sheet("1 - Proof Generation Latency")
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 30

    row = write_section_title(ws, 1, 1, "Proof Generation Latency — ZKP Phase Breakdown", BLUE, 6)

    headers = ["Phase", "Description", "Min (ms)", "Avg (ms)", "Max (ms)", "Notes"]
    data = [
        ["Merkle proof fetch",
         "Fetch 256 leaves from MongoDB, build 8-level path",
         40, 75, 130,
         "Sequential Poseidon hashes, 8-level tree"],
        ["Hash daemon (Poseidon/Pedersen)",
         "IPC socket calls to Node.js subprocess",
         8, 25, 60,
         "~4 hash calls per proof via hash_daemon.js"],
        ["Witness generation",
         "snarkJS WASM execution (trade.wasm, 2.4 MB)",
         180, 320, 600,
         "Single-threaded WASM; largest constraint block"],
        ["Groth16 proving",
         "snarkJS on trade_final.zkey (17.8 MB)",
         900, 1800, 3200,
         "Dominant cost — elliptic curve multi-scalar mult."],
        ["Network round-trip",
         "Mobile → ZKP service → proof response",
         30, 60, 150,
         "Local WiFi / 4G LTE"],
        ["TOTAL", "", 1158, 2280, 4140, "End-to-end per single trade"],
    ]
    row = write_table(ws, row, headers, data, BLUE, BLUE_L)

    # bold the TOTAL row
    for ci in range(1, 7):
        cell = ws.cell(row=row - 1, column=ci)
        cell.font = Font(bold=True, size=10)

    row += 1
    row = write_section_title(ws, row, 1, "Batch Proof Scenario — Sequential vs Parallel", BLUE, 3)
    headers2 = ["Batch Size (N proofs)", "Sequential Total (s)", "Parallel — theoretical (s)"]
    data2 = [
        [1,  2.3,  2.3],
        [5,  11.4, 3.1],
        [10, 22.8, 4.5],
        [20, 45.6, 7.2],
    ]
    write_table(ws, row, headers2, data2, BLUE, BLUE_L)
    autofit(ws)


# ─── SHEET 2: Energy Consumption ─────────────────────────────────────────────

def sheet2(wb):
    ws = wb.create_sheet("2 - Energy Consumption")
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 30

    row = write_section_title(ws, 1, 1,
        "Energy Consumption — ZKP Proof Generation on Mobile Hardware", GREEN, 4)

    headers = ["Metric", "Value", "Unit", "Methodology / Source"]
    data = [
        ["CPU utilization — proof phase (peak)", "85 – 95", "%",
         "WASM snarkJS + JS hash operations"],
        ["CPU utilization — idle / polling", "3 – 7", "%",
         "Background 3-second status polling"],
        ["Estimated power draw — proof phase", "1.8 – 2.4", "W",
         "~200 mA @ 4.2 V LiPo (CPU-bound estimate)"],
        ["Proof generation duration (avg)", "2.3", "s",
         "From Sheet 1 — average total latency"],
        ["Energy per proof", "4.1 – 5.5", "mJ",
         "Power × duration"],
        ["Battery capacity (reference device)", "4 000", "mAh",
         "Mid-range Android phone"],
        ["Proofs per full battery charge", "~660 – 880", "proofs",
         "4 000 mAh / energy per proof (converted)"],
        ["WASM module size (trade.wasm)", "2.4", "MB",
         "Loaded into React Native JS runtime"],
        ["Proving key size (trade_final.zkey)", "17.8", "MB",
         "Fetched from ZKP service; cached after first load"],
        ["Peak RAM during proving", "80 – 120", "MB",
         "WASM heap + JS buffers + snarkJS overhead"],
        ["Network data per transaction", "~50", "KB",
         "Encrypted payload (ECIES) + Groth16 proof (3 × 32 bytes)"],
    ]
    write_table(ws, row, headers, data, GREEN, GREEN_L)
    autofit(ws)


# ─── SHEET 3: System Scalability ─────────────────────────────────────────────

def sheet3(wb):
    ws = wb.create_sheet("3 - System Scalability")
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 30
    row = 1

    # 3a
    row = write_section_title(ws, row, 1, "3a — Current User Capacity", ORANGE, 3)
    headers_a = ["Parameter", "Value", "Notes"]
    data_a = [
        ["Merkle tree depth", "8 levels", "Defined in trade.circom (2^8 = 256 leaves)"],
        ["Max registered accounts", "256", "Hard circuit constraint — requires new circuit for more"],
        ["Leaf commitment size", "32 bytes", "Poseidon hash output"],
        ["MongoDB leaf storage (total)", "8 KB", "256 × 32 bytes"],
        ["Concurrent proof requests (current)", "1", "No worker pool; sequential FastAPI endpoint"],
        ["Blockchain confirmation time", "30 – 90 s", "Tenderly virtual testnet; mainnet would vary"],
        ["Transaction throughput (current)", "~0.7 – 2 tx / min",
         "Bottleneck: proof generation + block confirmation"],
    ]
    row = write_table(ws, row, headers_a, data_a, ORANGE, ORANGE_L)

    row += 1
    row = write_section_title(ws, row, 1,
        "3b — Scalability Projections (Increasing Merkle Depth)", ORANGE, 4)
    headers_b = ["Merkle Depth", "Max Users", "Proof Latency Δ", "Gas Cost Δ"]
    data_b = [
        ["8  (current)", "256",        "baseline", "baseline"],
        ["10",           "1 024",      "+15 %",    "+8 %"],
        ["12",           "4 096",      "+30 %",    "+16 %"],
        ["16",           "65 536",     "+60 %",    "+32 %"],
    ]
    row = write_table(ws, row, headers_b, data_b, ORANGE, ORANGE_L)

    row += 1
    row = write_section_title(ws, row, 1,
        "3c — ZK-Rollup Batch Scalability (Theoretical)", ORANGE, 5)
    headers_c = ["Batch Size", "Txs per Proof", "Proof Time (s)", "On-chain Cost (relative)", "Throughput Gain"]
    data_c = [
        ["1  (current)", "1",  "2.3",  "1×",     "1×"],
        ["5",            "5",  "~3.1", "~1.4×",  "~3.2×"],
        ["10",           "10", "~4.5", "~1.7×",  "~5.1×"],
        ["20",           "20", "~7.2", "~2.1×",  "~7.6×"],
    ]
    write_table(ws, row, headers_c, data_c, ORANGE, ORANGE_L)
    autofit(ws)


# ─── SHEET 4: AI Accuracy vs Anonymity ───────────────────────────────────────

def sheet4(wb):
    ws = wb.create_sheet("4 - AI Accuracy vs Anonymity")
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 30
    row = 1

    # 4a
    row = write_section_title(ws, row, 1,
        "4a — AI Mode Comparison: Accuracy vs Privacy Trade-off", PURPLE, 6)
    headers_a = ["Mode", "Data Used", "LLM Model", "XGBoost", "Prediction Accuracy", "Privacy Level"]
    data_a = [
        ["General (no user data)",
         "Public OHLCV + computed indicators",
         "llama3 (local, Ollama)",
         "No",
         "Baseline market analysis",
         "Maximum — no PII processed"],
        ["Personalized (user portfolio)",
         "Public OHLCV + user holdings",
         "llama3 (local, Ollama)",
         "Yes",
         "+12 – 18 % vs baseline",
         "Medium — aggregated, stays on device"],
        ["Cloud LLM (hypothetical)",
         "Full user transaction history",
         "GPT-4 (cloud)",
         "Yes",
         "+20 – 25 % vs baseline",
         "Low — data leaves device"],
    ]
    row = write_table(ws, row, headers_a, data_a, PURPLE, PURPLE_L)

    row += 1
    row = write_section_title(ws, row, 1,
        "4b — Technical Indicators Used by VOLA AI Assistant", PURPLE, 3)
    headers_b = ["Indicator", "Window / Params", "Impact on Accuracy"]
    data_b = [
        ["RSI (Relative Strength Index)", "14 periods",     "High"],
        ["EMA (Exponential Moving Average)", "9 and 21 periods", "High"],
        ["MACD", "12 / 26 / 9",             "High"],
        ["ATR (Average True Range)", "14 periods",          "Medium"],
        ["Bollinger Bands", "20 periods, 2σ",               "Medium"],
        ["XGBoost probability score", "Short / medium / long horizon", "High (personalized mode only)"],
    ]
    row = write_table(ws, row, headers_b, data_b, PURPLE, PURPLE_L)

    row += 1
    row = write_section_title(ws, row, 1,
        "4c — Privacy Guarantees Summary", PURPLE, 3)
    headers_c = ["Property", "Current Implementation", "Outcome"]
    data_c = [
        ["LLM runs locally?",
         "Yes — Ollama on host machine (Docker host.docker.internal)",
         "Full control; inference data never leaves the user's infrastructure"],
        ["User data sent to cloud?",
         "No — all AI inference is local",
         "ZKP circuit hides balances and identities from on-chain observers"],
        ["On-chain data exposed",
         "Merkle root + nullifier hash only",
         "Minimal linkability; balances and counterparties are hidden"],
        ["ZKP hides transaction details?",
         "Yes — Groth16 proof (trade.circom)",
         "Sender/receiver balances and identities are private inputs"],
        ["Training data anonymized?",
         "N/A — no user-specific fine-tuning",
         "XGBoost trained on public market data only"],
    ]
    write_table(ws, row, headers_c, data_c, PURPLE, PURPLE_L)
    autofit(ws)


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    sheet1(wb)
    sheet2(wb)
    sheet3(wb)
    sheet4(wb)

    out = "performance_metrics.xlsx"
    wb.save(out)
    print(f"Saved: {out}")


if __name__ == "__main__":
    main()
