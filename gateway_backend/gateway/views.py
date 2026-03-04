import random
import string
import threading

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

VISION_SERVICE_URL = "http://127.0.0.1:8081/api/v1/extract-id/"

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

        try:
            user = User.objects.get(email=email)
            try:
                profile = UserProfile.objects.get(user=user)
                wallet_address = profile.wallet_address
                full_name = profile.full_name if profile.full_name else name
            except UserProfile.DoesNotExist:
                wallet_address = temp_wallet if temp_wallet else "0x0000000000000000000000000000000000000000"
                full_name = name

                profile = user.profile
                profile.full_name = name
                profile.email = email
                profile.wallet_address = temp_wallet
                profile.is_email_verified = True
                profile.save()

            return Response({
                "status": "logged_in",
                "message": "Login Successful via Google",
                "username": user.username,
                "full_name": full_name,
                "wallet_address": wallet_address
            }, status=200)

        except User.DoesNotExist:
            if not temp_wallet:
                return Response({"error": "Wallet address required for new registration"}, status=400)

            base_username = name.replace(" ", "").lower() or email.split('@')[0]
            random_suffix = ''.join(random.choices(string.digits, k=4))
            new_username = f"{base_username[:10]}{random_suffix}"

            user = User.objects.create_user(
                username=new_username,
                email=email,
                password=User.objects.make_random_password()
            )
            user.is_active = True
            user.save()

            profile = user.profile
            profile.full_name = name
            profile.email = email
            profile.wallet_address = temp_wallet
            profile.is_email_verified = True
            profile.save()

            return Response({
                "status": "created",
                "message": "Account created via Google",
                "username": user.username,
                "full_name": name,
                "wallet_address": temp_wallet
            }, status=201)

class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if serializer.is_valid():
            data = serializer.validated_data

            user_data = {
                'username': data['username'],
                'password': data['password'],
                'email': data.get('email', ''),
                'full_name': data.get('full_name', ''),
                'phone': data.get('phone', ''),
                'wallet_address': data['wallet_address']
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

            if User.objects.filter(username=user_data['username']).exists():
                return HttpResponse(
                    "<h2 style='font-family: sans-serif; text-align: center;'>"
                    "Account already active! You can log in now."
                    "</h2>"
                )

            user = User.objects.create_user(
                username=user_data['username'],
                password=user_data['password'],
                email=user_data['email']
            )
            user.is_active = True
            user.save()

            profile = user.profile
            profile.full_name = user_data.get('full_name', '')
            profile.email = user_data.get('email', '')
            profile.phone = user_data.get('phone', '')
            profile.wallet_address = user_data.get('wallet_address', '')
            profile.is_email_verified = True
            profile.save()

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
                full_name = user.profile.full_name
                wallet_address = user.profile.wallet_address
            except UserProfile.DoesNotExist:
                full_name = ""
                wallet_address = ""

            return Response({
                "message": "Login Successful",
                "username": user.username,
                "full_name": full_name,
                "wallet_address": wallet_address,
            }, status=200)
        return Response(serializer.errors, status=400)

class UserMetadataView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({
            "message": f"Hello {request.user.username}, you are authorized!",
            "wallet_status": "Active"
        })
