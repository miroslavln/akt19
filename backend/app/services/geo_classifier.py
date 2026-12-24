import re
from typing import Dict, Optional, Tuple

# Official NUTS-3 codes for all 28 Bulgarian Oblasts (Provinces)
OBLASTS: Dict[str, Dict[str, str]] = {
    "BG311": {"bg": "Видин", "en": "Vidin"},
    "BG312": {"bg": "Монтана", "en": "Montana"},
    "BG313": {"bg": "Враца", "en": "Vratsa"},
    "BG314": {"bg": "Плевен", "en": "Pleven"},
    "BG315": {"bg": "Ловеч", "en": "Lovech"},
    "BG321": {"bg": "Велико Търново", "en": "Veliko Tarnovo"},
    "BG322": {"bg": "Габрово", "en": "Gabrovo"},
    "BG323": {"bg": "Русе", "en": "Ruse"},
    "BG324": {"bg": "Разград", "en": "Razgrad"},
    "BG325": {"bg": "Силистра", "en": "Silistra"},
    "BG331": {"bg": "Варна", "en": "Varna"},
    "BG332": {"bg": "Добрич", "en": "Dobrich"},
    "BG333": {"bg": "Шумен", "en": "Shumen"},
    "BG334": {"bg": "Търговище", "en": "Targovishte"},
    "BG341": {"bg": "Бургас", "en": "Burgas"},
    "BG342": {"bg": "Сливен", "en": "Sliven"},
    "BG343": {"bg": "Ямбол", "en": "Yambol"},
    "BG344": {"bg": "Стара Загора", "en": "Stara Zagora"},
    "BG411": {"bg": "София (столица)", "en": "Sofia City"},
    "BG412": {"bg": "София област", "en": "Sofia Province"},
    "BG413": {"bg": "Благоевград", "en": "Blagoevgrad"},
    "BG414": {"bg": "Перник", "en": "Pernik"},
    "BG415": {"bg": "Кюстендил", "en": "Kyustendil"},
    "BG421": {"bg": "Пловдив", "en": "Plovdiv"},
    "BG422": {"bg": "Хасково", "en": "Haskovo"},
    "BG423": {"bg": "Пазарджик", "en": "Pazardzhik"},
    "BG424": {"bg": "Смолян", "en": "Smolyan"},
    "BG425": {"bg": "Кърджали", "en": "Kardzhali"},
}

# Mapping of common Bulgarian cities / municipalities to NUTS-3 Oblast code
CITY_TO_OBLAST: Dict[str, str] = {
    "софия": "BG411", "столична": "BG411",
    "самоков": "BG412", "ботевград": "BG412", "своге": "BG412", "ихтиман": "BG412", "костинброд": "BG412", "елин пелин": "BG412", "сливница": "BG412", "етрополе": "BG412",
    "пловдив": "BG421", "асеновград": "BG421", "карлово": "BG421", "първомай": "BG421", "раковски": "BG421", "стамболийски": "BG421", "марица": "BG421", "родопи": "BG421", "хисаря": "BG421",
    "варна": "BG331", "аксаково": "BG331", "девня": "BG331", "провадия": "BG331", "бяла": "BG331", "белослав": "BG331",
    "бургас": "BG341", "несебър": "BG341", "поморие": "BG341", "созопол": "BG341", "карнобат": "BG341", "айтос": "BG341", "царево": "BG341", "приморско": "BG341",
    "стара загора": "BG344", "казанлък": "BG344", "чирпан": "BG344", "раднево": "BG344", "гълъбово": "BG344",
    "благоевград": "BG413", "петрич": "BG413", "сандански": "BG413", "разлог": "BG413", "банско": "BG413", "гоце делчев": "BG413", "симитли": "BG413",
    "велико търново": "BG321", "горна оряховица": "BG321", "свищов": "BG321", "павликени": "BG321", "елена": "BG321",
    "русе": "BG323", "бяла (русе)": "BG323", "тутракан": "BG325",
    "плевен": "BG314", "червен бряг": "BG314", "левски": "BG314", "белене": "BG314", "кнежа": "BG314",
    "пазарджик": "BG423", "велинград": "BG423", "панагюрище": "BG423", "пещера": "BG423", "септември": "BG423",
    "хасково": "BG422", "димитровград": "BG422", "свиленград": "BG422", "харманли": "BG422",
    "сливен": "BG342", "нова загора": "BG342", "котел": "BG342",
    "шумен": "BG333", "нови пазар": "BG333", "велики преслав": "BG333",
    "добрич": "BG332", "балчик": "BG332", "каварна": "BG332", "тервел": "BG332",
    "кърджали": "BG425", "момчилград": "BG425", "крумовград": "BG425", "ардино": "BG425",
    "враца": "BG313", "козлодуй": "BG313", "мездра": "BG313", "бяла слатина": "BG313",
    "кюстендил": "BG415", "дупница": "BG415", "бобов дол": "BG415",
    "монтана": "BG312", "лом": "BG312", "берковица": "BG312",
    "ловеч": "BG315", "троян": "BG315", "тетевен": "BG315", "луковит": "BG315",
    "перник": "BG414", "радомир": "BG414", "брезник": "BG414",
    "ямбол": "BG343", "елхово": "BG343", "тунджа": "BG343", "стралджа": "BG343",
    "габрово": "BG322", "севлиево": "BG322", "трявна": "BG322", "дряново": "BG322",
    "търговище": "BG334", "попово": "BG334", "омуртаг": "BG334",
    "разград": "BG324", "иссперих": "BG324", "исперих": "BG324", "кубрат": "BG324",
    "силистра": "BG325", "дулово": "BG325",
    "смолян": "BG424", "златоград": "BG424", "девин": "BG424", "чепеларе": "BG424",
    "видин": "BG311", "белоградчик": "BG311", "кула": "BG311",
}


def resolve_oblast(nuts_code: Optional[str], buyer_name: str, buyer_city: Optional[str], title_bg: str) -> Tuple[str, str, str]:
    """Resolve NUTS-3 Oblast code and bilingual names."""
    if nuts_code and nuts_code in OBLASTS:
        # Even if buyer headquarters is Sofia (BG411), if it's a national agency building in another oblast, try title check
        if nuts_code == "BG411" and any(k in buyer_name.lower() for k in ["агенция", "министерство", "нкжи", "автомагистрали", "напоителни"]):
            combined = title_bg.lower()
            for city_key, code in CITY_TO_OBLAST.items():
                if city_key != "софия" and city_key != "столична" and re.search(rf"\b{re.escape(city_key)}\b", combined):
                    return code, OBLASTS[code]["bg"], OBLASTS[code]["en"]
        return nuts_code, OBLASTS[nuts_code]["bg"], OBLASTS[nuts_code]["en"]

    search_space = f"{buyer_city or ''} {buyer_name} {title_bg}".lower()
    for city_key, code in CITY_TO_OBLAST.items():
        if city_key in search_space:
            return code, OBLASTS[code]["bg"], OBLASTS[code]["en"]

    return "BG411", OBLASTS["BG411"]["bg"], OBLASTS["BG411"]["en"]


def extract_municipality(buyer_name: str, buyer_city: Optional[str], oblast_name_bg: str) -> str:
    """Extract readable Bulgarian municipality / city name."""
    m = re.search(r"община\s+([а-яА-Яa-zA-Z\-\s]+)", buyer_name, flags=re.IGNORECASE)
    if m:
        name = m.group(1).strip().strip('"').strip("„").strip("“")
        # Trim trailing legal markers
        name = re.split(r"[,(\-–]", name)[0].strip()
        if name:
            return f"Община {name.title()}"
    if "столична община" in buyer_name.lower():
        return "Столична община"
    if buyer_city:
        clean_city = re.sub(r"^(гр\.|с\.|град)\s*", "", buyer_city.strip(), flags=re.IGNORECASE)
        if clean_city:
            return clean_city
    return oblast_name_bg


def classify_governance_level(buyer_name: str) -> str:
    """Classify contracting authority into national, provincial (regional/oblast), or municipal."""
    b = buyer_name.lower()

    municipal_markers = [
        "община", "столична община", "кметство", "район ", "общинско предприятие",
        "детска градина", "дг ", "оу ", "су ", "пг ", "читалище"
    ]
    if any(m in b for m in municipal_markers):
        return "municipal"

    provincial_markers = [
        "областна администрация", "областно пътно управление", "опу ",
        "водоснабдяване и канализация", "вик ", "мрежови експлоатационен район", "мер ",
        "регионална дирекция", "регионална инспекция", "риосв", "рзи", "мбал", "умбал",
        "горско стопанство", "дгс ", "длс "
    ]
    if any(p in b for p in provincial_markers):
        return "provincial"

    national_markers = [
        "министерство", "агенция", "апи", "пътна инфраструктура", "железопътна инфраструктура",
        "нкжи", "електроенергиен системен оператор", "есо ", "автомагистрали",
        "булгартрансгаз", "аец ", "нек ", "национална електрическа", "напоителни системи",
        "държавно предприятие", "пристанищна инфраструктура", "български пощи", "народно събрание",
        "министерски съвет"
    ]
    if any(n in b for n in national_markers):
        return "national"

    return "provincial"


def classify_work_category(cpv_code: Optional[str], title_bg: str, description_bg: Optional[str]) -> str:
    """Classify public works project into domain category for unit-cost benchmarking."""
    text = f"{title_bg} {description_bg or ''}".lower()
    cpv = cpv_code or ""

    if any(w in text for w in ["водопровод", "канализац", "вик ", "пречиствателна", "колектор", "питейна вода", "шахти"]) or cpv.startswith(("452313", "452324", "452521")):
        return "water_sewage"

    if any(w in text for w in ["парк", "алеи", "алея", "детска площадка", "спортна площадка", "озеленяван", "междублоков", "осветление", "благоустрояване"]) or cpv.startswith(("451127", "45236")):
        return "parks_urban"

    if any(w in text for w in ["вл ", "подстанция", "електропровод", "фотоволтаич", "стълбове", "антикорозион", "трафопост", "400 kv", "220 kv", "110 kv"]):
        return "energy_grid"

    if any(w in text for w in ["път ", "пътища", "пътна", "улица", "улици", "улична", "асфалт", "тротоар", "автомагистрал", "мост", "пътен", "изкърпване", "републикански път"]) or cpv.startswith(("45233", "45221")):
        return "road_infrastructure"

    if any(w in text for w in ["сграда", "сгради", "училище", "детска градина", "болница", "общежитие", "саниране", "енергийна ефективност", "покрив", "фасада", "читалище", "корпус"]) or cpv.startswith(("4521", "45321", "45261", "45453")):
        return "buildings_schools"

    return "other_construction"


# WGS84 center coordinates for all 28 Oblast capitals & major Bulgarian municipalities
OBLAST_CENTERS_GPS: Dict[str, Tuple[float, float]] = {
    "BG311": (43.9962, 22.8679),  # Vidin
    "BG312": (43.4085, 23.2257),  # Montana
    "BG313": (43.2102, 23.5529),  # Vratsa
    "BG314": (43.4170, 24.6067),  # Pleven
    "BG315": (43.1370, 24.7142),  # Lovech
    "BG321": (43.0757, 25.6172),  # Veliko Tarnovo
    "BG322": (42.8742, 25.3187),  # Gabrovo
    "BG323": (43.8356, 25.9657),  # Ruse
    "BG324": (43.5335, 26.5244),  # Razgrad
    "BG325": (44.1147, 27.2672),  # Silistra
    "BG331": (43.2141, 27.9147),  # Varna
    "BG332": (43.5726, 27.8273),  # Dobrich
    "BG333": (43.2712, 26.9361),  # Shumen
    "BG334": (43.2512, 26.5722),  # Targovishte
    "BG341": (42.5048, 27.4626),  # Burgas
    "BG342": (42.6817, 26.3222),  # Sliven
    "BG343": (42.4842, 26.5035),  # Yambol
    "BG344": (42.4258, 25.6345),  # Stara Zagora
    "BG411": (42.6977, 23.3219),  # Sofia City
    "BG412": (42.6660, 23.6000),  # Sofia Province (Elin Pelin / Samokov axis)
    "BG413": (42.0209, 23.0943),  # Blagoevgrad
    "BG414": (42.6052, 23.0378),  # Pernik
    "BG415": (42.2869, 22.6939),  # Kyustendil
    "BG421": (42.1354, 24.7453),  # Plovdiv
    "BG422": (41.9344, 25.5556),  # Haskovo
    "BG423": (42.1887, 24.3332),  # Pazardzhik
    "BG424": (41.5774, 24.7011),  # Smolyan
    "BG425": (41.6338, 25.3777),  # Kardzhali
}

TOWN_GPS: Dict[str, Tuple[float, float]] = {
    "свищов": (43.6188, 25.3503),
    "горна оряховица": (43.1278, 25.6908),
    "казанлък": (42.6194, 25.3930),
    "асеновград": (42.0125, 24.8780),
    "карлово": (42.6430, 24.8059),
    "петрич": (41.3980, 23.2070),
    "сандански": (41.5667, 23.2833),
    "банско": (41.8383, 23.4885),
    "гоце делчев": (41.5766, 23.7290),
    "самоков": (42.3370, 23.5528),
    "ботевград": (42.9080, 23.7933),
    "костинброд": (42.8115, 23.2156),
    "дупница": (42.2647, 23.1167),
    "велинград": (42.0275, 23.9915),
    "панагюрище": (42.5048, 24.1869),
    "димитровград": (42.0500, 25.6000),
    "свиленград": (41.7667, 26.2000),
    "несебър": (42.6592, 27.7350),
    "поморие": (42.5588, 27.6439),
    "созопол": (42.4173, 27.6962),
    "карнобат": (42.6500, 26.9833),
    "айтос": (42.7000, 27.2500),
    "козлодуй": (43.7789, 23.7206),
    "троян": (42.8943, 24.7159),
    "севлиево": (43.0258, 25.1039),
    "балчик": (43.4077, 28.1585),
    "каварна": (43.4333, 28.3333),
    "лом": (43.8211, 23.2367),
}


def resolve_project_gps(
    oblast_code: str,
    municipality: Optional[str],
    buyer_name: str,
    title_bg: str,
    external_id: str,
) -> Tuple[float, float]:
    """Resolve realistic WGS84 GPS coordinates for a Bulgarian public works project with deterministic street jitter."""
    import hashlib

    search_txt = f"{title_bg} {municipality or ''} {buyer_name}".lower()
    base_lat, base_lon = OBLAST_CENTERS_GPS.get(oblast_code, (42.6977, 23.3219))
    for town, coords in TOWN_GPS.items():
        if town in search_txt:
            base_lat, base_lon = coords
            break

    # Deterministic small offset (±0.022 deg ~ 1.5–2 km) so sibling projects in the same city appear as distinct pins
    digest = hashlib.sha256(external_id.encode("utf-8")).digest()
    d_lat = ((digest[0] / 255.0) - 0.5) * 0.042
    d_lon = ((digest[1] / 255.0) - 0.5) * 0.056
    # Keep coastal cities (Varna, Burgas) slightly inland/west if positive d_lon would push into Black Sea
    if oblast_code in ("BG331", "BG341") and d_lon > 0.008:
        d_lon = -abs(d_lon)
    return round(base_lat + d_lat, 5), round(base_lon + d_lon, 5)
