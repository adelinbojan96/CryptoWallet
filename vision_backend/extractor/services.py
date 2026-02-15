import easyocr
import cv2
import numpy as np
import re
import face_recognition
from datetime import datetime, date

reader = easyocr.Reader(['ro', 'en'], gpu=False)


def calculate_age_from_cnp(cnp):
    if not cnp or len(cnp) < 7:
        return None, False

    try:
        s = int(cnp[0])
        aa = int(cnp[1:3])
        ll = int(cnp[3:5])
        zz = int(cnp[5:7])

        century = 0
        if s in [1, 2]:
            century = 1900
        elif s in [5, 6]:
            century = 2000
        else:
            return None, False

        birth_year = century + aa
        birth_date = date(birth_year, ll, zz)

        today = date.today()
        age = today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))

        return age, age >= 18

    except Exception as e:
        print(f"Error calculating age: {e}")
        return None, False


def compare_faces(id_card_image_bytes, selfie_image_bytes):
    try:
        id_nparr = np.frombuffer(id_card_image_bytes, np.uint8)
        id_img = cv2.imdecode(id_nparr, cv2.IMREAD_COLOR)
        id_rgb = cv2.cvtColor(id_img, cv2.COLOR_BGR2RGB)

        selfie_nparr = np.frombuffer(selfie_image_bytes, np.uint8)
        selfie_img = cv2.imdecode(selfie_nparr, cv2.IMREAD_COLOR)
        selfie_rgb = cv2.cvtColor(selfie_img, cv2.COLOR_BGR2RGB)

        id_encodings = face_recognition.face_encodings(id_rgb)
        selfie_encodings = face_recognition.face_encodings(selfie_rgb)

        if not id_encodings or not selfie_encodings:
            return False, "0%", "Face not detected in one of the images"

        match = face_recognition.compare_faces([id_encodings[0]], selfie_encodings[0], tolerance=0.6)[0]
        face_distance = face_recognition.face_distance([id_encodings[0]], selfie_encodings[0])[0]
        match_percentage = max(0, (1 - face_distance) * 100)

        return match, f"{match_percentage:.2f}%", None

    except Exception as e:
        return False, "0%", str(e)


def process_identity_verification(id_card_bytes, selfie_bytes):
    response = {
        "success": False,
        "cnp": None,
        "age": None,
        "is_adult": False,
        "face_match": False,
        "match_percentage": "0%",
        "errors": []
    }

    try:
        nparr = np.frombuffer(id_card_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        ocr_results = reader.readtext(gray, detail=0)
        cnp_pattern = r'\b[1-8]\d{12}\b'

        for line in ocr_results:
            cnp_match = re.search(cnp_pattern, line)
            if cnp_match:
                response["cnp"] = cnp_match.group(0)
                break

        # age
        if response["cnp"]:
            age, is_adult = calculate_age_from_cnp(response["cnp"])
            response["age"] = age
            response["is_adult"] = is_adult
            if not is_adult:
                response["errors"].append("User is under 18")
        else:
            response["errors"].append("Could not extract CNP")

        # match checking
        is_match, percentage, err = compare_faces(id_card_bytes, selfie_bytes)
        response["face_match"] = is_match
        response["match_percentage"] = percentage
        if err:
            response["errors"].append(err)

        # response
        if response["is_adult"] and response["face_match"]:
            response["success"] = True

        return response

    except Exception as e:
        return {"success": False, "error": str(e)}