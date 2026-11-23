import hashlib
import hmac
import json
import logging
import os
import secrets
import threading

import httpx
import redis
from django.contrib.auth.hashers import make_password
from django.core.mail import send_mail
from django.db import IntegrityError, connection
from django.http import HttpResponse
from dotenv import load_dotenv
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .serializers import LoginSerializer, RegisterSerializer

load_dotenv()
logger = logging.getLogger(__name__)

# Config
ZK_SERVICE_URL = os.environ.get("ZK_SERVICE_URL")
ENCLAVE_SERVICE_URL = os.environ.get("ENCLAVE_SERVICE_URL", "http://zkp-calculator:8002")
PUBLIC_BASE_URL = os.environ.get("PUBLIC_BASE_URL", "http://100.126.72.9:8088")
_INTERNAL_SECRET = os.environ.get("INTERNAL_SERVICE_SECRET", "")
EMAIL_HMAC_KEY = os.environ["EMAIL_HMAC_KEY"].encode()  # crash on startup if missing
AI_SERVICE_URL = os.environ.get("AI_SERVICE_URL", "http://ai-backend:8003")

REGISTRATION_TTL = 3600  # seconds a verification link stays valid

_http = httpx.Client(timeout=30.0, follow_redirects=True)
_redis = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)


# Helpers
def email_hash(email: str) -> str:
    """Keyed hash: useless to an attacker who only has the DB."""
    return hmac.new(EMAIL_HMAC_KEY, email.strip().lower().encode(), hashlib.sha256).hexdigest()


def _zk_headers():
    return {"X-Internal-Token": _INTERNAL_SECRET}


def _proxy(method, path, **kwargs):
    """Single place for every call to the ZK service."""
    try:
        r = _http.request(method, f"{ZK_SERVICE_URL}{path}", headers=_zk_headers(), **kwargs)
        return Response(r.json(), status=r.status_code)
    except httpx.RequestError:
        logger.exception("ZK service request failed: %s %s", method, path)
        return Response({"error": "ZK Service Unavailable"}, status=503)


# ZK proxies
class SyncAccountsProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        last_id = request.query_params.get("last_id", -1)
        return _proxy("GET", "/sync-accounts/", params={"last_id": last_id})


class CheckTxStatusProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pending_id, *args, **kwargs):
        return _proxy("GET", f"/check-tx-status/{pending_id}/")


class MerkleLeavesProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        return _proxy("GET", "/merkle-leaves/")


class ZkGetProofsProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        return _proxy("POST", "/trade/get-proofs/", json=request.data)


class PoolStatusProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        token_id = request.query_params.get("token_id", "0")
        return _proxy("GET", "/pool-status/", params={"token_id": token_id}, timeout=10)


# Registration / auth
class RegisterView(APIView):
    """
    Nothing is written to the DB until the email link is clicked.
    Pending data lives in Redis (1h TTL) under a random token. The link
    carries only that token, never the password or email.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        data = serializer.validated_data
        username = data["username"]
        email = data["email"].strip().lower()
        e_hash = email_hash(email)

        if User.objects.filter(username=username).exists():
            return Response({"error": "Username is already taken."}, status=400)

        if User.objects.filter(email_hash=e_hash).exists():
            # same response as success, send nothing (no "email registered" oracle)
            return Response({"message": "If the details are valid, a verification email has been sent.",
                            "username": username, "waiting_for_verification": True}, status=201)

        token = secrets.token_urlsafe(32)
        _redis.setex(
            f"pending_reg:{token}",
            REGISTRATION_TTL,
            json.dumps({
                "username": username,
                "password_hash": make_password(data["password"]),
                "email_hash": e_hash,
            }),
        )

        link = f"{PUBLIC_BASE_URL}/api/gateway/verify-email/{token}/"
        html_message = f"""
        <!DOCTYPE html>
        <html>
        <head><meta charset="UTF-8"></head>
        <body style="margin: 0; padding: 0; background-color: #050B14; font-family: monospace;">
            <div style="max-width: 500px; background-color: #0F1B2D; padding: 40px; border-radius: 20px; border: 2px solid #C8E62E; text-align: center;">
                <h1 style="color: #C8E62E;">Confirm Account</h1>
                <a href="{link}" style="background-color: #C8E62E; color: #0F1B2D; padding: 18px 40px; text-decoration: none; border-radius: 15px; font-weight: 900; display: inline-block;">VERIFY EMAIL</a>
            </div>
        </body>
        </html>
        """

        def send_email_thread():
            try:
                send_mail(
                    subject="Verify your CryptoWallet Account",
                    message=f"Please verify your account here: {link}",
                    from_email="noreply@cryptowallet.com",
                    recipient_list=[email],
                    html_message=html_message,
                )
            except Exception:
                logger.exception("Error sending verification email")

        threading.Thread(target=send_email_thread, daemon=True).start()

        return Response({
            "message": "Verification email sent. Data pending activation.",
            "username": username,
            "waiting_for_verification": True,
        }, status=201)


class VerifyEmailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        raw = _redis.getdel(f"pending_reg:{token}") 
        if not raw:
            return HttpResponse("<h2 style='text-align: center;'>Invalid or expired link. Please register again.</h2>", status=400)

        pending = json.loads(raw)

        try:
            User.objects.create(
                username=pending["username"],
                password=pending["password_hash"],
                email_hash=pending["email_hash"],
            )
        except IntegrityError:
            return HttpResponse("<h2 style='text-align: center;'>Could not create account, please register again.</h2>", status=400)

        return HttpResponse("<h2 style='text-align: center;'>Success! Your account has been successfully confirmed.</h2>")

class CheckVerificationStatusView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        username = request.query_params.get("username")
        if not username:
            return Response({"error": "Username required"}, status=400)
        return Response({"verified": User.objects.filter(username=username).exists()})


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        user = serializer.validated_data["user"]
        refresh = RefreshToken.for_user(user)

        return Response({
            "message": "Login Successful",
            "id": user.id,
            "username": user.username,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        }, status=200)


# Profile

class UserMetadataView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        return Response({
            "username": f"@{user.username}",
            "memberSince": user.created_at.strftime("%B %Y"),
            "wallet_status": "Secure/Non-Custodial",
            "avatar_id": user.avatar_id,
        })


class UpdateUserView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        user = request.user
        if "avatar_id" in request.data:
            user.avatar_id = request.data["avatar_id"]
            user.save(update_fields=["avatar_id"])
        return Response({"message": "User updated successfully.", "avatar_id": user.avatar_id}, status=200)


# Tokens

class PublicTokensView(APIView):
    permission_classes = [AllowAny]

    UI_COLORS = ["#22C55E", "#F7931A", "#627EEA", "#14F195", "#2A5ADA", "#8247E5"]

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT token_id, slug, ticker, name FROM tokens WHERE is_active = TRUE;")
                rows = cursor.fetchall()
        except Exception:
            logger.exception("tokens query failed")
            return Response({"status": "error", "message": "Internal error"}, status=500)

        tokens = []
        for t_id, slug, ticker, name in rows:
            price = 1.0 if t_id == 0 else 0.0
            image = ""

            if t_id != 0:
                cached = _redis.get(f"price:{slug}")
                if cached:
                    try:
                        parsed = json.loads(cached)
                        price = float(parsed.get("current_price", 0))
                        image = parsed.get("image", "")
                    except (ValueError, TypeError):
                        pass

            tokens.append({
                "token_id": t_id,
                "name": name,
                "ticker": ticker.upper(),
                "color": self.UI_COLORS[t_id % len(self.UI_COLORS)],
                "current_price": price,
                "image": image,
            })

        return Response({"status": "success", "tokens": tokens})


class DeleteAccountView(APIView):
    # TODO: modify to meet the new standards
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        request.user.delete()
        return Response({"status": "success", "message": "Account deleted."})

class AIChatProxyView(APIView):
    #TODO: remove the print statements in the near future
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            payload = request.data.copy()
            target_url = f"{AI_SERVICE_URL}/chat"

            response = _http.post(
                target_url,
                json=payload,
                timeout=120
            )

            print(f"[DEBUG] AI Backend Status code response: {response.status_code}")
            print(f"[DEBUG] Brute AI response: {response.text}\n")

            if response.status_code != 200:
                return Response(
                    {"error": "AI Backend Error", "details": response.text},
                    status=response.status_code
                )

            return Response(response.json(), status=response.status_code)

        except httpx.RequestError as e:
            print(f"\n[DEBUG-ERROR] AI Service could not be contacted: {str(e)}\n")
            return Response(
                {"error": "AI Service is offline or unreachable", "details": str(e)},
                status=503
            )
        except Exception as e:
            print(f"\n[DEBUG-ERROR] General Gateway Error: {str(e)}\n")
            return Response(
                {"error": "Internal Gateway Error", "details": str(e)},
                status=500
            )
