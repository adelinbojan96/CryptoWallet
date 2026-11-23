from django.urls import path
from .views import (
    LoginView, RegisterView, VerifyEmailView, CheckVerificationStatusView,
    CheckTxStatusProxyView, MerkleLeavesProxyView, ZkGetProofsProxyView,
    SyncAccountsProxyView, PoolStatusProxyView, PublicTokensView,
    UserMetadataView, UpdateUserView, DeleteAccountView, AIChatProxyView,
)

urlpatterns = [
    path('login/', LoginView.as_view()),
    path('register/', RegisterView.as_view()),
    path('verify-email/<str:token>/', VerifyEmailView.as_view(), name='verify_email'),
    path('check-status/', CheckVerificationStatusView.as_view(), name='check_status'),
    path('check-tx-status/<str:pending_id>/', CheckTxStatusProxyView.as_view(), name='check_tx_status_proxy'),
    path('trade/get-proofs/', ZkGetProofsProxyView.as_view(), name='get_proofs_proxy'),
    path('trade/merkle-leaves/', MerkleLeavesProxyView.as_view(), name='merkle_leaves'),
    path('sync-accounts/', SyncAccountsProxyView.as_view(), name='sync_accounts_proxy'),
    path('metadata/', UserMetadataView.as_view(), name='user_metadata'),
    path('update-user/', UpdateUserView.as_view(), name='update_user'),
    path('pool-status/', PoolStatusProxyView.as_view(), name='pool_status_proxy'),
    path('public-tokens/', PublicTokensView.as_view(), name='public_tokens'),
    path('delete-account/', DeleteAccountView.as_view(), name='delete_account'),
    path('vola/chat/', AIChatProxyView.as_view(), name='vola_chat_proxy'),
]