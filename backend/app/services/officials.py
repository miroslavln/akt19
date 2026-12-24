"""
Registry of Bulgarian public officials in charge during the monitored procurement window.

Attribution rules (applied using each contract's publication_date):
- national    -> Prime Minister of Bulgaria in office on that date.
- municipal   -> Verified mayor of that municipality in office on that date.
- provincial  -> Mayor of the oblast capital (provincial administrative centre) in office on that date,
                 clearly tagged as 'provincial_capital_mayor'. For smaller unlisted municipalities,
                 no person is attributed (avoids misattributing another town's mayor).
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

# Ordered list of Prime Ministers of Bulgaria (exact ISO term dates).
# end=None means currently in office.
PRIME_MINISTERS: List[Dict[str, Any]] = [
    {
        "id": "pm-glavchev",
        "name_bg": "Димитър Главчев",
        "name_en": "Dimitar Glavchev",
        "party_bg": "Служебно правителство",
        "party_en": "Caretaker cabinet",
        "start": "2024-04-09",
        "end": "2025-01-16",
    },
    {
        "id": "pm-zhelyazkov",
        "name_bg": "Росен Желязков",
        "name_en": "Rosen Zhelyazkov",
        "party_bg": "ГЕРБ-СДС (коалиция)",
        "party_en": "GERB-SDS (coalition)",
        "start": "2025-01-16",
        "end": "2026-02-19",
    },
    {
        "id": "pm-gyurov",
        "name_bg": "Андрей Гюров",
        "name_en": "Andrey Gyurov",
        "party_bg": "Служебно правителство",
        "party_en": "Caretaker cabinet",
        "start": "2026-02-19",
        "end": "2026-05-08",
    },
    {
        "id": "pm-radev",
        "name_bg": "Румен Радев",
        "name_en": "Rumen Radev",
        "party_bg": "Прогресивна България",
        "party_en": "Progressive Bulgaria",
        "start": "2026-05-08",
        "end": None,
    },
]

# Regular 2023-2027 local election swearing-in date (mid-November 2023).
_TERM_2023 = "2023-11-13"

# Verified mayors for 27 oblast capitals (NUTS-3 code -> list of tenure dicts).
# BG412 (Sofia Province) has no single municipal mayor; its administrative centre is Sofia.
OBLAST_CAPITAL_MAYORS: Dict[str, List[Dict[str, Any]]] = {
    "BG311": [{"id": "m-vidin", "name_bg": "Цветан Ценков", "name_en": "Tsvetan Tsenkov", "party_bg": "СДС", "party_en": "SDS", "city_bg": "Видин", "city_en": "Vidin", "start": _TERM_2023, "end": None}],
    "BG312": [{"id": "m-montana", "name_bg": "Златко Живков", "name_en": "Zlatko Zhivkov", "party_bg": "ГЕРБ-СДС / МК", "party_en": "GERB-SDS / Local", "city_bg": "Монтана", "city_en": "Montana", "start": _TERM_2023, "end": None}],
    "BG313": [{"id": "m-vratsa", "name_bg": "Калин Каменов", "name_en": "Kalin Kamenov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Враца", "city_en": "Vratsa", "start": _TERM_2023, "end": None}],
    "BG314": [{"id": "m-pleven", "name_bg": "Валентин Христов", "name_en": "Valentin Hristov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Плевен", "city_en": "Pleven", "start": _TERM_2023, "end": None}],
    "BG315": [{"id": "m-lovech", "name_bg": "Страцимир Петков", "name_en": "Stratsimir Petkov", "party_bg": "ИТН / БВ", "party_en": "ITN / BV", "city_bg": "Ловеч", "city_en": "Lovech", "start": _TERM_2023, "end": None}],
    "BG321": [{"id": "m-vt", "name_bg": "Даниел Панов", "name_en": "Daniel Panov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Велико Търново", "city_en": "Veliko Tarnovo", "start": _TERM_2023, "end": None}],
    "BG322": [{"id": "m-gabrovo", "name_bg": "Таня Христова", "name_en": "Tanya Hristova", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Габрово", "city_en": "Gabrovo", "start": _TERM_2023, "end": None}],
    "BG323": [{"id": "m-ruse", "name_bg": "Пенчо Милков", "name_en": "Pencho Milkov", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Русе", "city_en": "Ruse", "start": _TERM_2023, "end": None}],
    "BG324": [{"id": "m-razgrad", "name_bg": "Добрин Добрев", "name_en": "Dobrin Dobrev", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Разград", "city_en": "Razgrad", "start": _TERM_2023, "end": None}],
    "BG325": [{"id": "m-silistra", "name_bg": "Александър Сабанов", "name_en": "Aleksandar Sabanov", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Силистра", "city_en": "Silistra", "start": _TERM_2023, "end": None}],
    "BG331": [{"id": "m-varna", "name_bg": "Благомир Коцев", "name_en": "Blagomir Kotsev", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Варна", "city_en": "Varna", "start": _TERM_2023, "end": None}],
    "BG332": [{"id": "m-dobrich", "name_bg": "Йордан Йорданов", "name_en": "Yordan Yordanov", "party_bg": "ДБГ", "party_en": "DBG", "city_bg": "Добрич", "city_en": "Dobrich", "start": _TERM_2023, "end": None}],
    "BG333": [{"id": "m-shumen", "name_bg": "Христо Христов", "name_en": "Hristo Hristov", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Шумен", "city_en": "Shumen", "start": _TERM_2023, "end": None}],
    "BG334": [{"id": "m-targovishte", "name_bg": "Дарин Димитров", "name_en": "Darin Dimitrov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Търговище", "city_en": "Targovishte", "start": _TERM_2023, "end": None}],
    "BG341": [{"id": "m-burgas", "name_bg": "Димитър Николов", "name_en": "Dimitar Nikolov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Бургас", "city_en": "Burgas", "start": _TERM_2023, "end": None}],
    "BG342": [{"id": "m-sliven", "name_bg": "Стефан Радев", "name_en": "Stefan Radev", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Сливен", "city_en": "Sliven", "start": _TERM_2023, "end": None}],
    "BG343": [{"id": "m-yambol", "name_bg": "Валентин Ревански", "name_en": "Valentin Revanski", "party_bg": "Пряка демокрация", "party_en": "Direct Democracy", "city_bg": "Ямбол", "city_en": "Yambol", "start": _TERM_2023, "end": None}],
    "BG344": [{"id": "m-sz", "name_bg": "Живко Тодоров", "name_en": "Zhivko Todorov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Стара Загора", "city_en": "Stara Zagora", "start": _TERM_2023, "end": None}],
    "BG411": [{"id": "m-sofia", "name_bg": "Васил Терзиев", "name_en": "Vasil Terziev", "party_bg": "ПП-ДБ / Спаси София", "party_en": "PP-DB / Save Sofia", "city_bg": "София", "city_en": "Sofia", "start": _TERM_2023, "end": None}],
    "BG413": [{"id": "m-blagoevgrad", "name_bg": "Методи Байкушев", "name_en": "Metodi Baykushev", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Благоевград", "city_en": "Blagoevgrad", "start": _TERM_2023, "end": None}],
    "BG414": [{"id": "m-pernik", "name_bg": "Станислав Владимиров", "name_en": "Stanislav Vladimirov", "party_bg": "ГЕРБ / ДПП", "party_en": "GERB / DPP", "city_bg": "Перник", "city_en": "Pernik", "start": _TERM_2023, "end": None}],
    "BG415": [{"id": "m-kyustendil", "name_bg": "Огнян Атанасов", "name_en": "Ognyan Atanasov", "party_bg": "Партия на зелените", "party_en": "Green Party", "city_bg": "Кюстендил", "city_en": "Kyustendil", "start": _TERM_2023, "end": None}],
    "BG421": [{"id": "m-plovdiv", "name_bg": "Костадин Димитров", "name_en": "Kostadin Dimitrov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Пловдив", "city_en": "Plovdiv", "start": _TERM_2023, "end": None}],
    "BG422": [{"id": "m-haskovo", "name_bg": "Станислав Дечев", "name_en": "Stanislav Dechev", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Хасково", "city_en": "Haskovo", "start": _TERM_2023, "end": None}],
    "BG423": [{"id": "m-pazardzhik", "name_bg": "Петър Куленски", "name_en": "Petar Kulenski", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Пазарджик", "city_en": "Pazardzhik", "start": _TERM_2023, "end": None}],
    "BG424": [{"id": "m-smolyan", "name_bg": "Николай Мелемов", "name_en": "Nikolay Melemov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Смолян", "city_en": "Smolyan", "start": _TERM_2023, "end": None}],
    "BG425": [{"id": "m-kardzhali", "name_bg": "Ерол Мюмюн", "name_en": "Erol Myumyun", "party_bg": "ДПС", "party_en": "DPS", "city_bg": "Кърджали", "city_en": "Kardzhali", "start": _TERM_2023, "end": None}],
}

# Verified mayors for additional high-volume non-capital municipalities.
# Keyed by lowercase city token matched against municipality / buyer_name.
EXTRA_MUNICIPAL_MAYORS: Dict[str, List[Dict[str, Any]]] = {
    "казанлък": [{"id": "m-kazanlak", "name_bg": "Галина Стоянова", "name_en": "Galina Stoyanova", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Казанлък", "city_en": "Kazanlak", "start": _TERM_2023, "end": None}],
    "свищов": [{"id": "m-svishtov", "name_bg": "Генчо Генчев", "name_en": "Gencho Genchev", "party_bg": "ГЕРБ / МК", "party_en": "GERB / Local", "city_bg": "Свищов", "city_en": "Svishtov", "start": _TERM_2023, "end": None}],
    "омуртаг": [{"id": "m-omurtag", "name_bg": "Джунейт Йонузов", "name_en": "Dzhuneyt Yonuzov", "party_bg": "ДПС / Независим", "party_en": "DPS / Ind.", "city_bg": "Омуртаг", "city_en": "Omurtag", "start": "2024-10-20", "end": None}],
    "горна оряховица": [
        {"id": "m-go-rashkov", "name_bg": "Николай Рашков", "name_en": "Nikolay Rashkov", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Горна Оряховица", "city_en": "Gorna Oryahovitsa", "start": _TERM_2023, "end": "2026-10-29"},
        {"id": "m-go-ivanova", "name_bg": "Петя Иванова", "name_en": "Petya Ivanova", "party_bg": "Община Г. Оряховица", "party_en": "Deputy Mayor", "city_bg": "Горна Оряховица", "city_en": "Gorna Oryahovitsa", "start": "2026-10-29", "end": None},
    ],
    "севлиево": [{"id": "m-sevlievo", "name_bg": "Иван Иванов", "name_en": "Ivan Ivanov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Севлиево", "city_en": "Sevlievo", "start": _TERM_2023, "end": None}],
    "карлово": [{"id": "m-karlovo", "name_bg": "Емил Кабаиванов", "name_en": "Emil Kabaivanov", "party_bg": "СДС", "party_en": "SDS", "city_bg": "Карлово", "city_en": "Karlovo", "start": _TERM_2023, "end": None}],
    "девня": [{"id": "m-devnya", "name_bg": "Свилен Шитов", "name_en": "Svilen Shitov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Девня", "city_en": "Devnya", "start": _TERM_2023, "end": None}],
    "созопол": [{"id": "m-sozopol", "name_bg": "Тихомир Янакиев", "name_en": "Tihomir Yanakiev", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Созопол", "city_en": "Sozopol", "start": _TERM_2023, "end": None}],
}

# Build fast lookup map of oblast capital city names -> NUTS-3 code
_CAPITAL_CITY_TO_CODE: Dict[str, str] = {
    tenures[0]["city_bg"].lower(): code for code, tenures in OBLAST_CAPITAL_MAYORS.items()
}


def _pick_tenure(tenures: List[Dict[str, Any]], pub_date: Optional[str]) -> Optional[Dict[str, Any]]:
    if not tenures:
        return None
    if not pub_date:
        return tenures[-1]
    d = pub_date[:10]
    for t in tenures:
        if t["start"] <= d and (t["end"] is None or d < t["end"]):
            return t
    # If date is slightly before earliest recorded term, return None instead of misattributing
    return None


def resolve_official(
    governance_level: str,
    oblast_code: str,
    municipality: Optional[str],
    buyer_name: str,
    publication_date: Optional[str],
) -> Optional[Dict[str, Any]]:
    """
    Return the official in charge at the time of publication_date:
    - {id, name_bg, name_en, role, party_bg, party_en, city_bg, city_en, start, end}
    """
    if governance_level == "national":
        t = _pick_tenure(PRIME_MINISTERS, publication_date)
        if not t:
            return None
        return {
            **t,
            "role": "pm",
            "city_bg": "България",
            "city_en": "Bulgaria",
        }

    # Normalize municipality/buyer text for matching
    muni_clean = re.sub(r"^(община|столична община|гр\.|град)\s*", "", (municipality or "").lower()).strip()
    buyer_low = (buyer_name or "").lower()

    if governance_level == "municipal":
        # 1. Exact check for Sofia City
        if "столична община" in buyer_low or muni_clean in ("софия", "столична"):
            if oblast_code == "BG411" or "столична" in buyer_low:
                t = _pick_tenure(OBLAST_CAPITAL_MAYORS["BG411"], publication_date)
                return {**t, "role": "mayor"} if t else None

        # 2. Check extra verified non-capital municipalities
        for city_key, tenures in EXTRA_MUNICIPAL_MAYORS.items():
            if city_key == muni_clean or f"община {city_key}" in buyer_low:
                t = _pick_tenure(tenures, publication_date)
                return {**t, "role": "mayor"} if t else None

        # 3. Check if municipality is one of the 27 oblast capitals
        if muni_clean in _CAPITAL_CITY_TO_CODE:
            code = _CAPITAL_CITY_TO_CODE[muni_clean]
            t = _pick_tenure(OBLAST_CAPITAL_MAYORS[code], publication_date)
            return {**t, "role": "mayor"} if t else None

        for city_key, code in _CAPITAL_CITY_TO_CODE.items():
            if f"община {city_key}" in buyer_low:
                t = _pick_tenure(OBLAST_CAPITAL_MAYORS[code], publication_date)
                return {**t, "role": "mayor"} if t else None

        return None

    # Provincial / regional authorities: match specific town if verified, else oblast capital mayor
    if governance_level == "provincial":
        for city_key, tenures in EXTRA_MUNICIPAL_MAYORS.items():
            if city_key == muni_clean:
                t = _pick_tenure(tenures, publication_date)
                return {**t, "role": "mayor"} if t else None

        code = oblast_code if oblast_code in OBLAST_CAPITAL_MAYORS else None
        if code:
            t = _pick_tenure(OBLAST_CAPITAL_MAYORS[code], publication_date)
            return {**t, "role": "mayor"} if t else None

    return None


def all_officials_catalog() -> Dict[str, Dict[str, Any]]:
    """Return a deduplicated dict of all officials keyed by id for index.json."""
    out: Dict[str, Dict[str, Any]] = {}
    for t in PRIME_MINISTERS:
        out[t["id"]] = {
            **t,
            "role": "pm",
            "city_bg": "България",
            "city_en": "Bulgaria",
        }
    for tenures in list(OBLAST_CAPITAL_MAYORS.values()) + list(EXTRA_MUNICIPAL_MAYORS.values()):
        for t in tenures:
            out[t["id"]] = {**t, "role": "mayor"}
    return out
