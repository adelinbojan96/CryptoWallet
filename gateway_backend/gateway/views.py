import random
import string
import threading
import hashlib
import os
from cryptography.fernet import Fernet
import psycopg2
import redis
import requests
from django.contrib.auth.models import User
from django.core import signing
from django.core.mail import send_mail
from django.http import HttpResponse
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated

from .models import UserProfile
from .serializers import RegisterSerializer, LoginSerializer

from rest_framework_simplejwt.tokens import RefreshToken
from pymongo import MongoClient
from dotenv import load_dotenv
import json

load_dotenv()
ZK_SERVICE_URL = os.environ.get("ZK_SERVICE_URL")
VISION_SERVICE_URL = os.environ.get("VISION_SERVICE_URL")

FERNET_KEY = os.environ.get("FERNET_KEY")
if not FERNET_KEY:
    FERNET_KEY = Fernet.generate_key().decode()
cipher = Fernet(FERNET_KEY.encode())

MASTER_ENCRYPTION_KEY = os.environ.get("MASTER_ENCRYPTION_KEY")
if MASTER_ENCRYPTION_KEY:
    db_cipher = Fernet(MASTER_ENCRYPTION_KEY.encode())
else:
    db_cipher = None

def encrypt_val(val):
    return cipher.encrypt(val.encode()).decode() if val else ""

def decrypt_val(val):
    try:
        return cipher.decrypt(val.encode()).decode() if val else ""
    except Exception:
        return ""

def hash_val(val):
    return hashlib.sha256(val.lower().encode()).hexdigest() if val else ""

# HELPER: Decripteaza state-ul din Mongo
def get_decrypted_state(account_doc):
    if account_doc and "encrypted_state" in account_doc and account_doc["encrypted_state"]:
        if db_cipher:
            try:
                decrypted = db_cipher.decrypt(account_doc["encrypted_state"].encode('utf-8')).decode('utf-8')
                return json.loads(decrypted)
            except Exception as e:
                print(f"Decryption error: {e}")
                pass
    return {"balance": "0", "salt": "0", "nonce": 0, "cost_basis": "0"}

class ZkTradeProxyView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        try:
            response = requests.post(f"{ZK_SERVICE_URL}/trade/", json=request.data)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class ZkRegisterProxyView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        try:
            response = requests.post(f"{ZK_SERVICE_URL}/register/", json=request.data)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class GatewayVerificationProxy(APIView):
    parser_classes = (MultiPartParser, FormParser)
    def post(self, request, *args, **kwargs):
        if 'id_card' not in request.FILES or 'selfie' not in request.FILES:
            return Response({"error": "Missing images"}, status=400)

        files_payload = {
            'id_card': (
                request.FILES['id_card'].name,
                request.FILES['id_card'],
                request.FILES['id_card'].content_type
            ),
            'selfie': (
                request.FILES['selfie'].name,
                request.FILES['selfie'],
                request.FILES['selfie'].content_type
            )
        }

        try:
            response = requests.post(VISION_SERVICE_URL, files=files_payload)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response(
                {"error": "Vision Service Unavailable", "details": str(e)},
                status=503
            )

class GoogleAuthView(APIView):
    permission_classes = [AllowAny]
    def post(self, request):
        id_token = request.data.get('id_token')
        temp_wallet = request.data.get('wallet_address')

        if not id_token:
            return Response({"error": "No ID token provided"}, status=400)

        try:
            google_validate_url = f"https://oauth2.googleapis.com/tokeninfo?id_token={id_token}"
            google_resp = requests.get(google_validate_url)
            if google_resp.status_code != 200:
                return Response({"error": "Invalid Google Token"}, status=400)

            google_data = google_resp.json()
            email = google_data.get('email')
            name = google_data.get('name', '')
            if not email:
                return Response({"error": "Google account has no email"}, status=400)
        except Exception as e:
            return Response({"error": "Failed to validate token", "details": str(e)}, status=400)

        hashed_email = hash_val(email)
        encrypted_email = encrypt_val(email)
        dummy_auth_email = f"{hashed_email[:30]}@hidden.local"

        try:
            profile = UserProfile.objects.get(email_hash=hashed_email)
            user = profile.user
            refresh = RefreshToken.for_user(user)

            return Response({
                "status": "logged_in",
                "message": "Login Successful via Google",
                "id": user.id,
                "username": user.username,
                "wallet_address": profile.wallet_address,
                "access": str(refresh.access_token),
                "refresh": str(refresh)
            }, status=200)

        except UserProfile.DoesNotExist:
            if not temp_wallet:
                return Response({"error": "Wallet address required for new registration"}, status=400)

            base_username = name.replace(" ", "").lower() or email.split('@')[0]
            random_suffix = ''.join(random.choices(string.digits, k=4))
            new_username = f"{base_username[:10]}{random_suffix}"

            user = User.objects.create_user(username=new_username, email=dummy_auth_email, password=User.objects.make_random_password())
            user.is_active = True
            user.save()

            profile, _ = UserProfile.objects.get_or_create(user=user)
            profile.email = encrypted_email
            profile.email_hash = hashed_email
            profile.wallet_address = temp_wallet
            profile.is_email_verified = True
            if hasattr(profile, 'username'):
                profile.username = new_username
            profile.save()

            try:
                requests.post(f"{ZK_SERVICE_URL}/register/", json={})
            except Exception as e:
                pass

            refresh = RefreshToken.for_user(user)

            return Response({
                "status": "created",
                "message": "Account created via Google",
                "username": user.username,
                "wallet_address": temp_wallet,
                "access": str(refresh.access_token),
                "refresh": str(refresh)
            }, status=201)

class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if serializer.is_valid():
            data = serializer.validated_data

            username_req = data['username']
            email_req = data.get('email', '')
            wallet_req = data.get('wallet_address', '')

            if User.objects.filter(username=username_req).exists():
                return Response({"error": "Username is already taken."}, status=400)

            hashed_email = hash_val(email_req)
            if UserProfile.objects.filter(email_hash=hashed_email).exists():
                return Response({"error": "Email is already registered."}, status=400)

            if wallet_req and UserProfile.objects.filter(wallet_address=wallet_req).exists():
                return Response({"error": "This device's secure wallet is already linked to an existing account. Please log in."}, status=400)

            user_data = {
                'username': username_req,
                'password': data['password'],
                'email': email_req,
                'public_key': request.data.get('public_key', ''),
                'wallet_address': wallet_req
            }

            signer = signing.TimestampSigner()
            token = signer.sign_object(user_data)
            verification_link = f"http://100.126.72.9:8088/api/gateway/verify-email/{token}/"

            html_message = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
            </head>
            <body style="margin: 0; padding: 0; background-color: #050B14; font-family: 'Courier New', monospace, sans-serif;">
                <table width="100%" border="0" cellspacing="0" cellpadding="0">
                    <tr>
                        <td align="center" style="padding: 40px 20px;">
                            <div style="max-width: 500px; background-color: #0F1B2D; padding: 40px; border-radius: 20px; border: 2px solid #C8E62E; box-shadow: 0 10px 25px rgba(0,0,0,0.8); text-align: center;">
                                <h1 style="color: #C8E62E; font-size: 26px; margin-bottom: 30px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">
                                    Confirm Account
                                </h1>
                                <p style="font-size: 15px; line-height: 1.8; color: #ece5e5; font-family: monospace; margin-bottom: 20px; text-align: left;">
                                    Hi <span style="color: #C8E62E;">{user_data['username']}</span>,
                                </p>
                                <p style="font-size: 15px; line-height: 1.8; color: #ece5e5; font-family: monospace; margin-bottom: 40px; text-align: left;">
                                    You have initiated a secure wallet creation on CryptoWallet.
                                    <br><br>
                                    To activate your blockchain identity, please verify this email address.
                                </p>
                                <div style="margin-bottom: 40px;">
                                    <a href="{verification_link}" style="background-color: #C8E62E; color: #0F1B2D; padding: 18px 40px; text-decoration: none; border-radius: 15px; font-weight: 900; font-size: 14px; display: inline-block; letter-spacing: 1px; font-family: monospace; box-shadow: 0 5px 15px rgba(200, 230, 46, 0.3);">
                                        VERIFY EMAIL
                                    </a>
                                </div>
                                <hr style="border: 0; border-top: 1px solid #4A6A8A; margin: 30px 0; opacity: 0.5;">
                                <p style="font-size: 12px; color: #4A6A8A; font-family: monospace; margin-bottom: 10px;">
                                    Or copy this link to your browser:
                                </p>
                                <p style="word-break: break-all; margin: 0;">
                                    <a href="{verification_link}" style="color: #C8E62E; font-size: 11px; text-decoration: none; font-family: monospace;">
                                        {verification_link}
                                    </a>
                                </p>
                            </div>
                        </td>
                    </tr>
                </table>
            </body>
            </html>
            """

            def send_email_thread():
                try:
                    send_mail(
                        subject='Verify your CryptoWallet Account',
                        message=f'Please verify your account here: {verification_link}',
                        from_email='noreply@cryptowallet.com',
                        recipient_list=[user_data['email']],
                        fail_silently=False,
                        html_message=html_message
                    )
                except Exception as e:
                    print(f"Error sending email in background: {e}")

            threading.Thread(target=send_email_thread).start()

            return Response({
                "message": "Verification email sent. Data pending activation.",
                "username": user_data['username'],
                "waiting_for_verification": True
            }, status=201)

        return Response(serializer.errors, status=400)

class VerifyEmailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        signer = signing.TimestampSigner()
        try:
            user_data = signer.unsign_object(token, max_age=3600)
            hashed_email = hash_val(user_data.get('email', ''))
            encrypted_email = encrypt_val(user_data.get('email', ''))
            dummy_auth_email = f"{hashed_email[:30]}@hidden.local"

            if UserProfile.objects.filter(email_hash=hashed_email).exists() or User.objects.filter(username=user_data['username']).exists():
                return HttpResponse(
                    "<h2 style='font-family: sans-serif; text-align: center;'>"
                    "Account already active! You can log in now."
                    "</h2>"
                )

            user = User.objects.create_user(
                username=user_data['username'],
                password=user_data['password'],
                email=dummy_auth_email
            )
            user.is_active = True
            user.save()

            UserProfile.objects.filter(user=user).update(
                email=encrypted_email,
                email_hash=hashed_email,
                wallet_address=user_data.get('wallet_address', ''),
                is_email_verified=True
            )

            try:
                requests.post(f"{ZK_SERVICE_URL}/register/", json={"public_key": user_data.get('public_key', '')})
            except Exception as e:
                pass

            return HttpResponse("""
                <html>
                    <head>
                        <title>Account Verified</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1">
                    </head>
                    <body style="font-family: sans-serif; text-align: center; padding-top: 50px;">
                        <h1>Success!</h1>
                        <p>Your account has been successfully confirmed.</p>
                        <p>You may now return to the app and log in.</p>
                    </body>
                </html>
            """)

        except signing.SignatureExpired:
            return HttpResponse("<h2 style='font-family: sans-serif; text-align: center;'>Link has expired. Please register again.</h2>", status=400)
        except signing.BadSignature:
            return HttpResponse("<h2 style='font-family: sans-serif; text-align: center;'>Invalid verification link.</h2>", status=400)
        except Exception as e:
            return HttpResponse(f"<h2 style='font-family: sans-serif; text-align: center;'>Error: {str(e)}</h2>", status=400)

class CheckVerificationStatusView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        username = request.query_params.get('username')
        if not username:
            return Response({"error": "Username required"}, status=400)

        try:
            user = User.objects.get(username=username)
            return Response({"verified": True}, status=200)
        except User.DoesNotExist:
            return Response({"verified": False}, status=200)

class LoginView(APIView):
    permission_classes = [AllowAny]
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.validated_data['user']
            try:
                wallet_address = user.profile.wallet_address
            except UserProfile.DoesNotExist:
                wallet_address = ""

            refresh = RefreshToken.for_user(user)

            return Response({
                "message": "Login Successful",
                "id": user.id,
                "username": user.username,
                "wallet_address": wallet_address,
                "access": str(refresh.access_token),
                "refresh": str(refresh)
            }, status=200)
        return Response(serializer.errors, status=400)

class UserMetadataView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            user = request.user
            profile = UserProfile.objects.get(user=user)
            real_email = decrypt_val(profile.email)
            is_verified = profile.is_email_verified
            wallet_address = profile.wallet_address
        except UserProfile.DoesNotExist:
            real_email = ""
            is_verified = False
            wallet_address = ""

        member_since = user.date_joined.strftime("%B %Y") if user.date_joined else "Unknown"

        return Response({
            "username": f"@{user.username}",
            "email": real_email,
            "memberSince": member_since,
            "isVerified": is_verified,
            "wallet_address": wallet_address,
            "wallet_status": "Secure/Non-Custodial",
            "avatar_id": profile.avatar_id
        })

class UpdateUserView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user
        try:
            profile = UserProfile.objects.get(user=user)
        except UserProfile.DoesNotExist:
            return Response({"error": "Profile not found."}, status=404)

        data = request.data

        if 'avatar_id' in data:
            profile.avatar_id = data['avatar_id']

        if 'password' in data:
            profile.password = data['password']

        profile.save()
        return Response({"message": "User updated successfully.", "avatar_id": profile.avatar_id}, status=200)

class BalanceView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, user_id):
        try:
            mongo_uri = os.environ.get("MONGO_URI")
            client = MongoClient(mongo_uri)
            db = client["CryptoWalletDB"]

            usd_account = db.accounts.find_one({
                "user_id": int(user_id),
                "token_id": 0
            })

            # Extragem si decriptam starea pentru a lua USD balance
            state = get_decrypted_state(usd_account)
            balance = state.get("balance", "0") if usd_account else "0"

            return Response({
                "status": "success",
                "user_id": user_id,
                "usd_balance": balance
            }, status=200)

        except Exception as e:
            return Response({
                "status": "error",
                "message": str(e)
            }, status=500)

class CurrenciesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, user_id):
        try:
            mongo_uri = os.environ.get("MONGO_URI")
            db_url = os.environ.get("DATABASE_URL")
            redis_host = os.environ.get("REDIS_HOST", "localhost")

            client = MongoClient(mongo_uri)
            db = client["CryptoWalletDB"]

            user_assets = list(db.accounts.find({
                "user_id": int(user_id),
                "token_id": {"$ne": 0}
            }))

            conn = psycopg2.connect(db_url)
            cursor = conn.cursor()
            cursor.execute("SELECT token_id, slug, ticker, name FROM tokens WHERE is_active = TRUE AND token_id != 0;")

            db_tokens = {}
            for row in cursor.fetchall():
                t_id, slug, ticker, name = row
                db_tokens[t_id] = {
                    "slug": slug,
                    "ticker": ticker.upper(),
                    "name": name
                }
            conn.close()

            r = redis.Redis(host=redis_host, port=6379, db=0, decode_responses=True)

            total_crypto_usd = 0.0
            total_cost_usd = 0.0
            assets_data = []

            ui_colors = ["#F7931A", "#627EEA", "#14F195", "#2A5ADA", "#8247E5", "#FF5733", "#00C2FF", "#FF33A6", "#33FFB5", "#F0E68C"]

            for acc in user_assets:
                state = get_decrypted_state(acc)
                bal_str = state.get("balance", "0")
                cost_basis_str = state.get("cost_basis", "0")

                bal_float = float(bal_str) / (10**18)
                cost_basis_float = float(cost_basis_str) / (10**18)

                if bal_float > 0:
                    t_id = acc.get("token_id")
                    token_info = db_tokens.get(t_id)

                    if token_info:
                        slug = token_info["slug"]
                        redis_data = r.get(f"price:{slug}")

                        current_price = 0.0
                        if redis_data:
                            parsed_data = json.loads(redis_data)
                            current_price = float(parsed_data.get("current_price", 0.0))

                        fiat_value = bal_float * current_price
                        total_crypto_usd += fiat_value
                        total_cost_usd += cost_basis_float

                        color = ui_colors[t_id % len(ui_colors)]

                        asset_profit_usd = fiat_value - cost_basis_float
                        asset_profit_percentage = ((fiat_value / cost_basis_float) - 1) * 100 if cost_basis_float > 0 else 0.0

                        assets_data.append({
                            "token_id": t_id,
                            "name": token_info["name"],
                            "ticker": token_info["ticker"],
                            "color": color,
                            "balance_crypto": bal_float,
                            "fiat_value": fiat_value,
                            "current_price": current_price,
                            "cost_basis": cost_basis_float,
                            "profit_usd": asset_profit_usd,
                            "profit_percentage": asset_profit_percentage
                        })

            for asset in assets_data:
                if total_crypto_usd > 0:
                    asset["percentage"] = (asset["fiat_value"] / total_crypto_usd) * 100
                else:
                    asset["percentage"] = 0.0

            assets_data = sorted(assets_data, key=lambda x: x["percentage"], reverse=True)

            profit_usd = total_crypto_usd - total_cost_usd
            profit_percentage = ((total_crypto_usd / total_cost_usd) - 1) * 100 if total_cost_usd > 0 else 0.0

            return Response({
                "status": "success",
                "total_crypto_usd": total_crypto_usd,
                "profit_usd": profit_usd,
                "profit_percentage": profit_percentage,
                "assets": assets_data
            }, status=200)

        except Exception as e:
            return Response({"status": "error", "message": str(e)}, status=500)
