import random
import string
import threading
import hashlib
import os
from cryptography.fernet import Fernet
import psycopg2
import redis
import requests
import pika
import asyncio
import websockets

from eth_account.messages import encode_defunct
from web3 import Web3
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth.models import User
from django.core import signing
from django.core.mail import send_mail
from django.http import HttpResponse
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.db import transaction
from .models import UserProfile, Contact
from .serializers import RegisterSerializer, LoginSerializer

from rest_framework_simplejwt.tokens import RefreshToken
from pymongo import MongoClient
from dotenv import load_dotenv
import json

load_dotenv()
ZK_SERVICE_URL = os.environ.get("ZK_SERVICE_URL")
ENCLAVE_SERVICE_URL = os.environ.get("ENCLAVE_SERVICE_URL", "http://zkp-calculator:8002")

# FERNET key used for not seeing the mail address directly on db
FERNET_KEY = os.environ.get("FERNET_KEY")
AI_SERVICE_URL = os.environ.get("AI_SERVICE_URL")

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

class NotificationProxyConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        await self.accept()
        user_id = self.scope['url_route']['kwargs']['user_id']
        target_url = f"ws://notifications-service:8000/ws/notifications/{user_id}"

        try:
            self.backend_ws = await websockets.connect(target_url)
            self.listen_task = asyncio.create_task(self.listen_to_backend())
        except Exception as e:
            print(f"Eroare la conectarea proxy-ului WS: {e}")
            await self.close()

    async def listen_to_backend(self):
        try:
            while True:
                message = await self.backend_ws.recv()
                await self.send(text_data=message)
        except websockets.exceptions.ConnectionClosed:
            await self.close()

    async def disconnect(self, close_code):
        if hasattr(self, 'listen_task'):
            self.listen_task.cancel()
        if hasattr(self, 'backend_ws'):
            await self.backend_ws.close()

    async def receive(self, text_data=None, bytes_data=None):
        if hasattr(self, 'backend_ws'):
            await self.backend_ws.send(text_data)

class ZkGenerateProofProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            response = requests.post(f"{ENCLAVE_SERVICE_URL}/generate-proof", json=request.data, timeout=120)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "Enclave Service Unavailable", "details": str(e)}, status=503)

class ZkInitiateProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        payload = request.data.copy()
        recipient_address = payload.get("recipient_address")

        try:
            profile = UserProfile.objects.get(wallet_address__iexact=recipient_address)
            payload["receiver_id"] = profile.user.id
            payload["sender_id"] = request.user.id
            payload["sender_address"] = request.user.profile.wallet_address

            response = requests.post(f"{ZK_SERVICE_URL}/trade/initiate/", json=payload)

            if response.status_code != 200:
                return Response(response.json(), status=response.status_code)

            zk_data = response.json()

            rmq_transfer_payload = {
                "type": "transfer_request",
                "user_id": profile.user.id,
                "pending_id": zk_data.get("pending_id"),
                "encrypted_payload": payload.get("encrypted_payload"),
            }
            publish_to_rabbitmq("notifications_exchange", rmq_transfer_payload)

            if profile.expo_push_token:
                push_payload = {
                    "to": profile.expo_push_token,
                    "sound": "default",
                    "title": "Incoming Transfer",
                    "body": f"Transfer incoming from {request.user.profile.wallet_address[:6]}...",
                    "data": rmq_transfer_payload
                }
                try:
                    requests.post("https://exp.host/--/api/v2/push/send", json=push_payload, timeout=5)
                except: pass

            return Response(zk_data, status=200)

        except UserProfile.DoesNotExist:
            return Response({"error": "Recipient not found"}, status=404)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class ZkAcceptProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        payload = request.data.copy()
        try:
            response = requests.post(f"{ZK_SERVICE_URL}/trade/accept/", json=payload)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class ZkTradeProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            payload = request.data.copy()

            if payload.get("action") == "transfer":
                recipient_address = payload.get("recipient_address")
                if not recipient_address:
                    return Response({"error": "Recipient address is required"}, status=400)

                try:
                    profile = UserProfile.objects.get(wallet_address__iexact=recipient_address)
                    payload["receiver_id"] = profile.user.id
                except UserProfile.DoesNotExist:
                    return Response({"error": "Recipient address not found in the system."}, status=404)

            response = requests.post(f"{ZK_SERVICE_URL}/trade/", json=payload)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class SyncAccountsProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        try:
            last_id = request.query_params.get('last_id', -1)
            response = requests.get(f"{ZK_SERVICE_URL}/sync-accounts/?last_id={last_id}")
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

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
            temp_public_key = request.data.get('public_key', '')

            base_username = name.replace(" ", "").lower() or email.split('@')[0]
            random_suffix = ''.join(random.choices(string.digits, k=4))
            new_username = f"{base_username[:10]}{random_suffix}"
            existing_ids = set(User.objects.values_list('id', flat=True))
            next_id = 1
            while next_id in existing_ids:
                next_id += 1

            user = User.objects.create_user(
                id=next_id,
                username=new_username,
                email=dummy_auth_email,
                password=User.objects.make_random_password()
            )
            user.is_active = True
            user.save()

            profile, _ = UserProfile.objects.get_or_create(user=user)
            profile.email = encrypted_email
            profile.email_hash = hashed_email
            profile.wallet_address = temp_wallet
            profile.public_key = temp_public_key
            profile.is_email_verified = True
            profile.save()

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

            existing_ids = set(User.objects.values_list('id', flat=True))

            next_id = 1
            while next_id in existing_ids:
                next_id += 1

            user = User.objects.create_user(
                id=next_id,
                username=user_data['username'],
                password=user_data['password'],
                email=dummy_auth_email
            )
            user.is_active = True
            user.save()

            profile = user.profile
            profile.email = encrypted_email
            profile.email_hash = hashed_email
            profile.wallet_address = user_data.get('wallet_address', '')
            profile.public_key = user_data.get('public_key', '')
            profile.is_email_verified = True
            profile.save()

            try:
                res = requests.post(f"{ZK_SERVICE_URL}/register-empty/", json={
                    "public_key": profile.public_key,
                    "user_id": user.id
                })
            except Exception as e:
                print("ZK REGISTER EXCEPTION:", str(e))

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
                profile = user.profile
                wallet_address = profile.wallet_address
                push_token = request.data.get('expo_push_token')
                if push_token and profile.expo_push_token != push_token:
                    profile.expo_push_token = push_token
                    profile.save()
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

        # only avatar id for now
        if 'avatar_id' in data:
            profile.avatar_id = data['avatar_id']

        profile.save()
        return Response({"message": "User updated successfully.", "avatar_id": profile.avatar_id}, status=200)

class CurrenciesView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request, user_id):
        try:
            response = requests.get(f"{ZK_SERVICE_URL}/internal/currencies/{user_id}/")
            return Response(response.json(), status=response.status_code)
        except Exception as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class ContactListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        contacts = Contact.objects.filter(owner=request.user).select_related('contact_user')

        data = []
        for c in contacts:
            try:
                profile = UserProfile.objects.get(user=c.contact_user)
                wallet_address = profile.wallet_address
                public_key = getattr(profile, 'public_key', '')
                avatar_id = getattr(profile, 'avatar_id', None)
            except UserProfile.DoesNotExist:
                wallet_address = ""
                public_key = ""
                avatar_id = None

            data.append({
                "id": c.id,
                "username": c.contact_user.username,
                "wallet_address": wallet_address,
                "public_key": public_key,
                "avatar_id": avatar_id
            })

        return Response(data)

    def post(self, request):
        target_address = request.data.get('wallet_address') or request.data.get('address')

        if not target_address:
            return Response({"error": "wallet_address is required"}, status=400)

        try:
            target_profile = UserProfile.objects.get(wallet_address__iexact=target_address)
            contact, created = Contact.objects.get_or_create(
                owner=request.user,
                contact_user=target_profile.user,
            )
            return Response({"status": "success", "message": "Contact added"}, status=201)
        except UserProfile.DoesNotExist:
            return Response({"error": "User with this address not found"}, status=404)

def publish_to_rabbitmq(exchange_name, payload):
    try:
        connection = pika.BlockingConnection(pika.ConnectionParameters(host=os.getenv("RABBITMQ_HOST", "localhost")))
        channel = connection.channel()
        channel.exchange_declare(exchange=exchange_name, exchange_type='fanout', durable=True)

        channel.basic_publish(
            exchange=exchange_name,
            routing_key='',
            body=json.dumps(payload),
            properties=pika.BasicProperties(delivery_mode=2)
        )
        connection.close()
    except Exception as e:
        print(f"RabbitMQ Publish Error: {e}")

class RequestContactView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        wallet_address = request.data.get('wallet_address') or request.data.get('address')

        if not wallet_address:
            return Response({"error": "wallet_address is required"}, status=400)

        try:
            target_profile = UserProfile.objects.get(wallet_address__iexact=wallet_address)
            target_user_id = target_profile.user.id
        except UserProfile.DoesNotExist:
            return Response({"error": "Wallet address not found in our system."}, status=404)

        current_user = request.user
        if target_user_id == current_user.id:
            return Response({"error": "You cannot add yourself."}, status=400)

        try:
            requester_profile = UserProfile.objects.get(user=current_user)
            requester_wallet = requester_profile.wallet_address
        except UserProfile.DoesNotExist:
            requester_wallet = ""

        rmq_payload = {
            "type": "CONTACT_REQUEST",
            "requester_id": current_user.id,
            "requester_wallet": requester_wallet,
            "target_user_id": target_user_id
        }
        publish_to_rabbitmq("notifications_exchange", rmq_payload)
        return Response({"status": "success", "message": "Contact request sent."}, status=200)

class AcceptContactView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        requester_id = request.data.get('requester_id')
        if not requester_id:
            return Response({"error": "requester_id is required"}, status=400)

        current_user = request.user

        if str(current_user.id) == str(requester_id):
            return Response({"error": "You cannot accept yourself as a contact."}, status=400)

        try:
            requester_user = User.objects.get(id=requester_id)
        except User.DoesNotExist:
            return Response({"error": "Requester not found."}, status=404)

        try:
            with transaction.atomic():
                Contact.objects.get_or_create(
                    owner=current_user,
                    contact_user=requester_user
                )

                Contact.objects.get_or_create(
                    owner=requester_user,
                    contact_user=current_user
                )

            publish_to_rabbitmq("notifications_exchange", {
                "type": "CONTACT_ACCEPTED",
                "target_user_id": requester_id,
                "accepted_by_id": current_user.id
            })

            return Response({"status": "success", "message": "Mutual contacts established."}, status=200)

        except Exception as e:
            return Response({"error": "Failed to create contacts", "details": str(e)}, status=500)


class DeleteContactView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, contact_id):
        try:
            contact = Contact.objects.get(id=contact_id, owner=request.user)
            contact.delete()

            return Response({"status": "success", "message": "Contact removed successfully."}, status=200)

        except Contact.DoesNotExist:
            return Response({"error": "Contact not found or you don't have permission to delete it."}, status=404)
        except Exception as e:
            return Response({"error": "Failed to delete contact", "details": str(e)}, status=500)

class MerkleLeavesProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        try:
            response = requests.get(f"{ZK_SERVICE_URL}/merkle-leaves/")
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class ZkGetProofsProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            response = requests.post(f"{ZK_SERVICE_URL}/trade/get-proofs/", json=request.data)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)

class PoolStatusProxyView(APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request, *args, **kwargs):
        try:
            token_id = request.query_params.get('token_id', '0')

            response = requests.get(f"{ZK_SERVICE_URL}/pool-status/?token_id={token_id}", timeout=10)
            return Response(response.json(), status=response.status_code)
        except requests.exceptions.RequestException as e:
            return Response({"error": "ZK Service Unavailable", "details": str(e)}, status=503)


class PublicTokensView(APIView):
    permission_classes = [AllowAny]
    def get(self, request):
        try:
            db_url = os.environ.get("DATABASE_URL")
            conn = psycopg2.connect(db_url)
            cursor = conn.cursor()
            cursor.execute("SELECT token_id, slug, ticker, name FROM tokens WHERE is_active = TRUE;")

            tokens_info = []
            ui_colors = ["#22C55E", "#F7931A", "#627EEA", "#14F195", "#2A5ADA", "#8247E5"]
            r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

            for row in cursor.fetchall():
                t_id, slug, ticker, name = row
                redis_data = r.get(f"price:{slug}")
                current_price = 1.0 if t_id == 0 else 0.0
                image_url = ""

                if redis_data and t_id != 0:
                    try:
                        parsed_data = json.loads(redis_data)
                        current_price = float(parsed_data.get("current_price", 0))
                        image_url = parsed_data.get("image", "")
                    except:
                        pass

                tokens_info.append({
                    "token_id": t_id,
                    "name": name,
                    "ticker": ticker.upper(),
                    "color": ui_colors[t_id % len(ui_colors)],
                    "current_price": current_price,
                    "image": image_url
                })

            conn.close()
            return Response({"status": "success", "tokens": tokens_info})
        except Exception as e:
            return Response({"status": "error", "message": str(e)}, status=500)

class UserInfoView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        address = request.query_params.get('address')
        if not address:
            return Response({"error": "Address is required"}, status=400)

        try:
            profile = UserProfile.objects.get(wallet_address__iexact=address)
            return Response({
                "wallet_address": profile.wallet_address,
                "public_key": profile.public_key,
                "username": profile.user.username
            }, status=200)
        except UserProfile.DoesNotExist:
            return Response({"error": "User not found on the network"}, status=404)

class DeleteAccountView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        user = request.user
        try:
            profile = UserProfile.objects.get(user=user)
            wallet_address = profile.wallet_address
            bridge_resp = requests.post(
                f"{ZK_SERVICE_URL}/decommission/",
                json={"wallet_address": wallet_address},
                timeout=15
            )

            if bridge_resp.status_code != 200:
                return Response({"error": "Failed to decommission slots on the ZK Bridge."}, status=500)

            user.delete()

            return Response({"status": "success", "message": "Account liquidated and identity wiped."})
        except Exception as e:
            return Response({"error": str(e)}, status=500)

class AIChatProxyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            payload = request.data.copy()
            print(f"\n[DEBUG] 1. Request primit de la mobil: {payload}")
            print(f"[DEBUG] 2. AI_SERVICE_URL din .env este: {AI_SERVICE_URL}")

            target_url = f"{AI_SERVICE_URL}/chat"
            print(f"[DEBUG] 3. Gateway-ul încearcă să trimită POST către: {target_url}")

            response = requests.post(
                target_url,
                json=payload,
                timeout=120
            )

            print(f"[DEBUG] 4. AI Backend a răspuns cu Status Code: {response.status_code}")
            print(f"[DEBUG] 5. Răspunsul brut de la AI: {response.text}\n")

            if response.status_code != 200:
                return Response(
                    {"error": "AI Backend Error", "details": response.text},
                    status=response.status_code
                )

            return Response(response.json(), status=response.status_code)

        except requests.exceptions.RequestException as e:
            print(f"\n[DEBUG-EROARE] 💥 AI Service nu a putut fi contactat: {str(e)}\n")
            return Response(
                {"error": "AI Service is offline or unreachable", "details": str(e)},
                status=503
            )
        except Exception as e:
            print(f"\n[DEBUG-EROARE] Eroare generală în Gateway: {str(e)}\n")
            return Response(
                {"error": "Internal Gateway Error", "details": str(e)},
                status=500
            )
