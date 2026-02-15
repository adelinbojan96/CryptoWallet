# gateway/urls.py
from django.urls import path
from .views import LoginView, RegisterView, GatewayVerificationProxy, VerifyEmailView, CheckVerificationStatusView, GoogleAuthView

urlpatterns = [
    path('login/', LoginView.as_view()),
    path('register/', RegisterView.as_view()),
    path('verify-identity/', GatewayVerificationProxy.as_view()),
    path('verify-email/<str:token>/', VerifyEmailView.as_view(), name='verify_email'),
    path('check-status/', CheckVerificationStatusView.as_view(), name='check_status'),
    path('api/gateway/google-auth/', GoogleAuthView.as_view()),
]