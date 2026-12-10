"""Egyptian governorates (official 27) and major cities.

Names only — no fees, no invented business data. Shipping fees are
owner-configured ShippingRate rows. City lists cover major
population centres per governorate and are editable business data.
"""

GOVERNORATES = [
    ("Cairo", "القاهرة"), ("Giza", "الجيزة"), ("Alexandria", "الإسكندرية"),
    ("Dakahlia", "الدقهلية"), ("Red Sea", "البحر الأحمر"),
    ("Beheira", "البحيرة"), ("Fayoum", "الفيوم"), ("Gharbia", "الغربية"),
    ("Ismailia", "الإسماعيلية"), ("Menofia", "المنوفية"),
    ("Minya", "المنيا"), ("Qaliubiya", "القليوبية"),
    ("New Valley", "الوادي الجديد"), ("Suez", "السويس"),
    ("Aswan", "أسوان"), ("Assiut", "أسيوط"), ("Beni Suef", "بني سويف"),
    ("Port Said", "بورسعيد"), ("Damietta", "دمياط"),
    ("Sharkia", "الشرقية"), ("South Sinai", "جنوب سيناء"),
    ("Kafr El Sheikh", "كفر الشيخ"), ("Matrouh", "مطروح"),
    ("Luxor", "الأقصر"), ("Qena", "قنا"), ("North Sinai", "شمال سيناء"),
    ("Sohag", "سوهاج"),
]

CITIES = {
    "Cairo": ["Nasr City", "Heliopolis", "Maadi", "Shubra", "Helwan", "New Cairo"],
    "Giza": ["Dokki", "Mohandessin", "6th of October", "Sheikh Zayed", "Haram", "Imbaba"],
    "Alexandria": ["Smouha", "Sidi Gaber", "Montaza", "Agami", "Borg El Arab"],
    "Dakahlia": ["Mansoura", "Talkha", "Mit Ghamr", "Sinbillawin", "Belqas"],
    "Qaliubiya": ["Benha", "Shubra El Kheima", "Qalyub", "Khanka", "Tukh"],
    "Gharbia": ["Tanta", "El Mahalla El Kubra", "Kafr El Zayat", "Zefta"],
    "Menofia": ["Shibin El Kom", "Menouf", "Ashmoun", "Sadat City"],
    "Sharkia": ["Zagazig", "10th of Ramadan", "Belbeis", "Minya El Qamh"],
    "Beheira": ["Damanhour", "Kafr El Dawwar", "Rashid", "Edku"],
    "Ismailia": ["Ismailia City", "Fayed", "Qantara"],
    "Suez": ["Suez City", "Arbaeen", "Faisal"],
    "Port Said": ["Port Said City", "Port Fouad"],
    "Damietta": ["Damietta City", "New Damietta", "Faraskour", "Kafr Saad"],
    "Fayoum": ["Fayoum City", "Sinnuris", "Tamiya"],
    "Beni Suef": ["Beni Suef City", "El Wasta", "Nasser"],
    "Minya": ["Minya City", "Mallawi", "Samalut"],
    "Assiut": ["Assiut City", "Dayrout", "Manfalut"],
    "Sohag": ["Sohag City", "Akhmim", "Tahta"],
    "Qena": ["Qena City", "Nag Hammadi", "Qus"],
    "Luxor": ["Luxor City", "Armant", "Esna"],
    "Aswan": ["Aswan City", "Kom Ombo", "Edfu"],
    "Red Sea": ["Hurghada", "Safaga", "Quseir", "Marsa Alam"],
    "Matrouh": ["Marsa Matrouh", "El Alamein", "Siwa"],
    "Kafr El Sheikh": ["Kafr El Sheikh City", "Desouk", "Baltim"],
    "North Sinai": ["Arish", "Sheikh Zuweid", "Rafah"],
    "South Sinai": ["Sharm El Sheikh", "Dahab", "Nuweiba", "Tor"],
    "New Valley": ["Kharga", "Dakhla", "Farafra"],
}
