"""
Registry of Bulgarian public officials in charge across 2021–2026.

Attribution rules (applied using each contract's publication_date):
- national    -> Prime Minister of Bulgaria in office on that date.
- municipal   -> Verified mayor of that municipality in office on that date.
- provincial  -> Mayor of the oblast capital (provincial administrative centre) in office on that date.
                 For smaller unlisted municipalities, no person is attributed.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

# Ordered list of Prime Ministers of Bulgaria (exact ISO term dates).
# end=None means currently in office.
PRIME_MINISTERS: List[Dict[str, Any]] = [
    {
        "id": "pm-petkov",
        "name_bg": "Кирил Петков",
        "name_en": "Kiril Petkov",
        "party_bg": "ПП (коалиция)",
        "party_en": "PP (coalition)",
        "start": "2021-12-13",
        "end": "2022-08-02",
    },
    {
        "id": "pm-donev",
        "name_bg": "Гълъб Донев",
        "name_en": "Galab Donev",
        "party_bg": "Служебно правителство",
        "party_en": "Caretaker cabinet",
        "start": "2022-08-02",
        "end": "2023-06-06",
    },
    {
        "id": "pm-denkov",
        "name_bg": "Николай Денков",
        "name_en": "Nikolai Denkov",
        "party_bg": "ПП-ДБ (ротационно)",
        "party_en": "PP-DB (rotation)",
        "start": "2023-06-06",
        "end": "2024-04-09",
    },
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

_TERM_2019 = "2019-11-12"
_TERM_2023 = "2023-11-13"

# Verified mayors for 27 oblast capitals across both 2019–2023 and 2023–2027 terms.
OBLAST_CAPITAL_MAYORS: Dict[str, List[Dict[str, Any]]] = {
    "BG311": [
        {"id": "m-vidin", "name_bg": "Цветан Ценков", "name_en": "Tsvetan Tsenkov", "party_bg": "СДС", "party_en": "SDS", "city_bg": "Видин", "city_en": "Vidin", "start": _TERM_2019, "end": None},
    ],
    "BG312": [
        {"id": "m-montana", "name_bg": "Златко Живков", "name_en": "Zlatko Zhivkov", "party_bg": "ГЕРБ-СДС / МК", "party_en": "GERB-SDS / Local", "city_bg": "Монтана", "city_en": "Montana", "start": _TERM_2019, "end": None},
    ],
    "BG313": [
        {"id": "m-vratsa", "name_bg": "Калин Каменов", "name_en": "Kalin Kamenov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Враца", "city_en": "Vratsa", "start": _TERM_2019, "end": None},
    ],
    "BG314": [
        {"id": "m-pleven-spartanski", "name_bg": "Георг Спартански", "name_en": "Georg Spartanski", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Плевен", "city_en": "Pleven", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-pleven", "name_bg": "Валентин Христов", "name_en": "Valentin Hristov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Плевен", "city_en": "Pleven", "start": _TERM_2023, "end": None},
    ],
    "BG315": [
        {"id": "m-lovech-marinova", "name_bg": "Корнелия Маринова", "name_en": "Korneliya Marinova", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Ловеч", "city_en": "Lovech", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-lovech", "name_bg": "Страцимир Петков", "name_en": "Stratsimir Petkov", "party_bg": "ИТН / БВ", "party_en": "ITN / BV", "city_bg": "Ловеч", "city_en": "Lovech", "start": _TERM_2023, "end": None},
    ],
    "BG321": [
        {"id": "m-vt", "name_bg": "Даниел Панов", "name_en": "Daniel Panov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Велико Търново", "city_en": "Veliko Tarnovo", "start": _TERM_2019, "end": None},
    ],
    "BG322": [
        {"id": "m-gabrovo", "name_bg": "Таня Христова", "name_en": "Tanya Hristova", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Габрово", "city_en": "Gabrovo", "start": _TERM_2019, "end": None},
    ],
    "BG323": [
        {"id": "m-ruse", "name_bg": "Пенчо Милков", "name_en": "Pencho Milkov", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Русе", "city_en": "Ruse", "start": _TERM_2019, "end": None},
    ],
    "BG324": [
        {"id": "m-razgrad-boyadzhiev", "name_bg": "Денчо Бояджиев", "name_en": "Dencho Boyadzhiev", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Разград", "city_en": "Razgrad", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-razgrad", "name_bg": "Добрин Добрев", "name_en": "Dobrin Dobrev", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Разград", "city_en": "Razgrad", "start": _TERM_2023, "end": None},
    ],
    "BG325": [
        {"id": "m-silistra-naydenov", "name_bg": "Юлиян Найденов", "name_en": "Yuliyan Naydenov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Силистра", "city_en": "Silistra", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-silistra", "name_bg": "Александър Сабанов", "name_en": "Aleksandar Sabanov", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Силистра", "city_en": "Silistra", "start": _TERM_2023, "end": None},
    ],
    "BG331": [
        {"id": "m-varna-portnih", "name_bg": "Иван Портних", "name_en": "Ivan Portnih", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Варна", "city_en": "Varna", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-varna", "name_bg": "Благомир Коцев", "name_en": "Blagomir Kotsev", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Варна", "city_en": "Varna", "start": _TERM_2023, "end": None},
    ],
    "BG332": [
        {"id": "m-dobrich", "name_bg": "Йордан Йорданов", "name_en": "Yordan Yordanov", "party_bg": "ДБГ", "party_en": "DBG", "city_bg": "Добрич", "city_en": "Dobrich", "start": _TERM_2019, "end": None},
    ],
    "BG333": [
        {"id": "m-shumen-lhristov", "name_bg": "Любомир Христов", "name_en": "Lyubomir Hristov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Шумен", "city_en": "Shumen", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-shumen", "name_bg": "Христо Христов", "name_en": "Hristo Hristov", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Шумен", "city_en": "Shumen", "start": _TERM_2023, "end": None},
    ],
    "BG334": [
        {"id": "m-targovishte", "name_bg": "Дарин Димитров", "name_en": "Darin Dimitrov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Търговище", "city_en": "Targovishte", "start": _TERM_2019, "end": None},
    ],
    "BG341": [
        {"id": "m-burgas", "name_bg": "Димитър Николов", "name_en": "Dimitar Nikolov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Бургас", "city_en": "Burgas", "start": _TERM_2019, "end": None},
    ],
    "BG342": [
        {"id": "m-sliven", "name_bg": "Стефан Радев", "name_en": "Stefan Radev", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Сливен", "city_en": "Sliven", "start": _TERM_2019, "end": None},
    ],
    "BG343": [
        {"id": "m-yambol", "name_bg": "Валентин Ревански", "name_en": "Valentin Revanski", "party_bg": "Пряка демокрация", "party_en": "Direct Democracy", "city_bg": "Ямбол", "city_en": "Yambol", "start": _TERM_2019, "end": None},
    ],
    "BG344": [
        {"id": "m-sz", "name_bg": "Живко Тодоров", "name_en": "Zhivko Todorov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Стара Загора", "city_en": "Stara Zagora", "start": _TERM_2019, "end": None},
    ],
    "BG411": [
        {"id": "m-sofia-fandakova", "name_bg": "Йорданка Фандъкова", "name_en": "Yordanka Fandakova", "party_bg": "ГЕРБ-СДС", "party_en": "GERB-SDS", "city_bg": "София", "city_en": "Sofia", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-sofia", "name_bg": "Васил Терзиев", "name_en": "Vasil Terziev", "party_bg": "ПП-ДБ / Спаси София", "party_en": "PP-DB / Save Sofia", "city_bg": "София", "city_en": "Sofia", "start": _TERM_2023, "end": None},
    ],
    "BG413": [
        {"id": "m-blg-stoyanov", "name_bg": "Илко Стоянов", "name_en": "Ilko Stoyanov", "party_bg": "ИТН", "party_en": "ITN", "city_bg": "Благоевград", "city_en": "Blagoevgrad", "start": "2021-07-08", "end": _TERM_2023},
        {"id": "m-blagoevgrad", "name_bg": "Методи Байкушев", "name_en": "Metodi Baykushev", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Благоевград", "city_en": "Blagoevgrad", "start": _TERM_2023, "end": None},
    ],
    "BG414": [
        {"id": "m-pernik", "name_bg": "Станислав Владимиров", "name_en": "Stanislav Vladimirov", "party_bg": "ГЕРБ / ДПП", "party_en": "GERB / DPP", "city_bg": "Перник", "city_en": "Pernik", "start": _TERM_2019, "end": None},
    ],
    "BG415": [
        {"id": "m-kyustendil-paunov", "name_bg": "Петър Паунов", "name_en": "Petar Paunov", "party_bg": "ГЕРБ / КП", "party_en": "GERB / KP", "city_bg": "Кюстендил", "city_en": "Kyustendil", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-kyustendil", "name_bg": "Огнян Атанасов", "name_en": "Ognyan Atanasov", "party_bg": "Партия на зелените", "party_en": "Green Party", "city_bg": "Кюстендил", "city_en": "Kyustendil", "start": _TERM_2023, "end": None},
    ],
    "BG421": [
        {"id": "m-plovdiv-dimitrov", "name_bg": "Здравко Димитров", "name_en": "Zdravko Dimitrov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Пловдив", "city_en": "Plovdiv", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-plovdiv", "name_bg": "Костадин Димитров", "name_en": "Kostadin Dimitrov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Пловдив", "city_en": "Plovdiv", "start": _TERM_2023, "end": None},
    ],
    "BG422": [
        {"id": "m-haskovo", "name_bg": "Станислав Дечев", "name_en": "Stanislav Dechev", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Хасково", "city_en": "Haskovo", "start": _TERM_2019, "end": None},
    ],
    "BG423": [
        {"id": "m-pz-popov", "name_bg": "Тодор Попов", "name_en": "Todor Popov", "party_bg": "Новото време", "party_en": "Novoto Vreme", "city_bg": "Пазарджик", "city_en": "Pazardzhik", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-pazardzhik", "name_bg": "Петър Куленски", "name_en": "Petar Kulenski", "party_bg": "ПП-ДБ", "party_en": "PP-DB", "city_bg": "Пазарджик", "city_en": "Pazardzhik", "start": _TERM_2023, "end": None},
    ],
    "BG424": [
        {"id": "m-smolyan", "name_bg": "Николай Мелемов", "name_en": "Nikolay Melemov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Смолян", "city_en": "Smolyan", "start": _TERM_2019, "end": None},
    ],
    "BG425": [
        {"id": "m-kardzhali-azis", "name_bg": "Хасан Азис", "name_en": "Hasan Azis", "party_bg": "ДПС", "party_en": "DPS", "city_bg": "Кърджали", "city_en": "Kardzhali", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-kardzhali", "name_bg": "Ерол Мюмюн", "name_en": "Erol Myumyun", "party_bg": "ДПС", "party_en": "DPS", "city_bg": "Кърджали", "city_en": "Kardzhali", "start": _TERM_2023, "end": None},
    ],
}

# Verified mayors for additional high-volume non-capital municipalities.
EXTRA_MUNICIPAL_MAYORS: Dict[str, List[Dict[str, Any]]] = {
    "казанлък": [{"id": "m-kazanlak", "name_bg": "Галина Стоянова", "name_en": "Galina Stoyanova", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Казанлък", "city_en": "Kazanlak", "start": _TERM_2019, "end": None}],
    "свищов": [{"id": "m-svishtov", "name_bg": "Генчо Генчев", "name_en": "Gencho Genchev", "party_bg": "ГЕРБ / МК", "party_en": "GERB / Local", "city_bg": "Свищов", "city_en": "Svishtov", "start": _TERM_2019, "end": None}],
    "омуртаг": [
        {"id": "m-omurtag-eshrefov", "name_bg": "Ешреф Ешрефов", "name_en": "Eshref Eshrefov", "party_bg": "ДПС", "party_en": "DPS", "city_bg": "Омуртаг", "city_en": "Omurtag", "start": _TERM_2019, "end": "2024-10-20"},
        {"id": "m-omurtag", "name_bg": "Джунейт Йонузов", "name_en": "Dzhuneyt Yonuzov", "party_bg": "ДПС / Независим", "party_en": "DPS / Ind.", "city_bg": "Омуртаг", "city_en": "Omurtag", "start": "2024-10-20", "end": None},
    ],
    "горна оряховица": [
        {"id": "m-go-dobrev", "name_bg": "Добромир Добрев", "name_en": "Dobromir Dobrev", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Горна Оряховица", "city_en": "Gorna Oryahovitsa", "start": _TERM_2019, "end": _TERM_2023},
        {"id": "m-go-rashkov", "name_bg": "Николай Рашков", "name_en": "Nikolay Rashkov", "party_bg": "Независим", "party_en": "Independent", "city_bg": "Горна Оряховица", "city_en": "Gorna Oryahovitsa", "start": _TERM_2023, "end": "2026-10-29"},
        {"id": "m-go-ivanova", "name_bg": "Петя Иванова", "name_en": "Petya Ivanova", "party_bg": "Община Г. Оряховица", "party_en": "Deputy Mayor", "city_bg": "Горна Оряховица", "city_en": "Gorna Oryahovitsa", "start": "2026-10-29", "end": None},
    ],
    "севлиево": [{"id": "m-sevlievo", "name_bg": "Иван Иванов", "name_en": "Ivan Ivanov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Севлиево", "city_en": "Sevlievo", "start": _TERM_2019, "end": None}],
    "карлово": [{"id": "m-karlovo", "name_bg": "Емил Кабаиванов", "name_en": "Emil Kabaivanov", "party_bg": "СДС", "party_en": "SDS", "city_bg": "Карлово", "city_en": "Karlovo", "start": _TERM_2019, "end": None}],
    "девня": [{"id": "m-devnya", "name_bg": "Свилен Шитов", "name_en": "Svilen Shitov", "party_bg": "ГЕРБ", "party_en": "GERB", "city_bg": "Девня", "city_en": "Devnya", "start": _TERM_2019, "end": None}],
    "созопол": [{"id": "m-sozopol", "name_bg": "Тихомир Янакиев", "name_en": "Tihomir Yanakiev", "party_bg": "БСП", "party_en": "BSP", "city_bg": "Созопол", "city_en": "Sozopol", "start": _TERM_2019, "end": None}],
}

_CAPITAL_CITY_TO_CODE: Dict[str, str] = {
    tenures[-1]["city_bg"].lower(): code for code, tenures in OBLAST_CAPITAL_MAYORS.items()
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
    return None


def resolve_official(
    governance_level: str,
    oblast_code: str,
    municipality: Optional[str],
    buyer_name: str,
    publication_date: Optional[str],
) -> Optional[Dict[str, Any]]:
    if governance_level == "national":
        t = _pick_tenure(PRIME_MINISTERS, publication_date)
        if not t:
            return None
        return {**t, "role": "pm", "city_bg": "България", "city_en": "Bulgaria"}

    muni_clean = re.sub(r"^(община|столична община|гр\.|град)\s*", "", (municipality or "").lower()).strip()
    buyer_low = (buyer_name or "").lower()

    if governance_level == "municipal":
        if "столична община" in buyer_low or muni_clean in ("софия", "столична"):
            if oblast_code == "BG411" or "столична" in buyer_low:
                t = _pick_tenure(OBLAST_CAPITAL_MAYORS["BG411"], publication_date)
                return {**t, "role": "mayor"} if t else None

        for city_key, tenures in EXTRA_MUNICIPAL_MAYORS.items():
            if city_key == muni_clean or f"община {city_key}" in buyer_low:
                t = _pick_tenure(tenures, publication_date)
                return {**t, "role": "mayor"} if t else None

        if muni_clean in _CAPITAL_CITY_TO_CODE:
            code = _CAPITAL_CITY_TO_CODE[muni_clean]
            t = _pick_tenure(OBLAST_CAPITAL_MAYORS[code], publication_date)
            return {**t, "role": "mayor"} if t else None

        for city_key, code in _CAPITAL_CITY_TO_CODE.items():
            if f"община {city_key}" in buyer_low:
                t = _pick_tenure(OBLAST_CAPITAL_MAYORS[code], publication_date)
                return {**t, "role": "mayor"} if t else None

        return None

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
    out: Dict[str, Dict[str, Any]] = {}
    for t in PRIME_MINISTERS:
        out[t["id"]] = {**t, "role": "pm", "city_bg": "България", "city_en": "Bulgaria"}
    for tenures in list(OBLAST_CAPITAL_MAYORS.values()) + list(EXTRA_MUNICIPAL_MAYORS.values()):
        for t in tenures:
            out[t["id"]] = {**t, "role": "mayor"}
    return out


def tenures_by_scope() -> Dict[str, List[Dict[str, Any]]]:
    """Return ordered tenure lists keyed by scope: 'national' or NUTS-3 oblast code (e.g. 'BG411')."""
    scopes: Dict[str, List[Dict[str, Any]]] = {
        "national": [{**t, "role": "pm", "city_bg": "България", "city_en": "Bulgaria"} for t in PRIME_MINISTERS]
    }
    for code, tenures in OBLAST_CAPITAL_MAYORS.items():
        scopes[code] = [{**t, "role": "mayor"} for t in tenures]
    return scopes
