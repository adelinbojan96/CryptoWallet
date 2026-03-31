from django.urls import path
from .views import (
    LoginView,
    RegisterView,
    GatewayVerificationProxy,
    VerifyEmailView,
    CheckVerificationStatusView,
    GoogleAuthView,
    ZkTradeProxyView,
    ZkRegisterProxyView,
    BalanceView,
    UserMetadataView,
    UpdateUserView,
    CurrenciesView,
    ZkInitiateProxyView,
    ZkAcceptProxyView,
    UserInfoProxyView,
    MerkleLeavesProxyView
)

urlpatterns = [
    path('login/', LoginView.as_view()),
    path('register/', RegisterView.as_view()),
    path('verify-identity/', GatewayVerificationProxy.as_view()),
    path('verify-email/<str:token>/', VerifyEmailView.as_view(), name='verify_email'),
    path('check-status/', CheckVerificationStatusView.as_view(), name='check_status'),
    path('google-auth/', GoogleAuthView.as_view()),
    path('trade/initiate/', ZkInitiateProxyView.as_view(), name='initiate_proxy'),
    path('trade/accept/', ZkAcceptProxyView.as_view(), name='accept_proxy'),
    path('trade/', ZkTradeProxyView.as_view(), name='trade_proxy'),
    path('zk-register/', ZkRegisterProxyView.as_view(), name='zk_register_proxy'),
    path('wallet/balance/<int:user_id>/', BalanceView.as_view()),
    path('metadata/', UserMetadataView.as_view(), name='user_metadata'),
    path('update-user/', UpdateUserView.as_view(), name='update_user'),
    path('currencies/<int:user_id>/', CurrenciesView.as_view(), name='currencies'),
    path('user-info/', UserInfoProxyView.as_view(), name='user_info'),
    path('trade/merkle-leaves/', MerkleLeavesProxyView.as_view(), name='merkle_leaves')
]
