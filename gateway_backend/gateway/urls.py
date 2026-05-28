from django.urls import path
from .views import (
    LoginView,
    RegisterView,
    VerifyEmailView,
    CheckVerificationStatusView,
    ZkTradeProxyView,
    UserMetadataView,
    UpdateUserView,
    CurrenciesView,
    ZkInitiateProxyView,
    ZkAcceptProxyView,
    MerkleLeavesProxyView,
    ZkGetProofsProxyView,
    PoolStatusProxyView,
    ContactListView,
    RequestContactView,
    AcceptContactView,
    AIChatProxyView,
    UserInfoView,
    SyncAccountsProxyView,
    PublicTokensView,
    ZkGenerateProofProxyView,
    DeleteAccountView,
    DeleteContactView,
    CheckTxStatusProxyView,
)

urlpatterns = [
    # login/register
    path('login/', LoginView.as_view()),
    path('register/', RegisterView.as_view()),
    path('verify-email/<str:token>/', VerifyEmailView.as_view(), name='verify_email'),
    path('check-status/', CheckVerificationStatusView.as_view(), name='check_status'),
    path('check-tx-status/<str:pending_id>/', CheckTxStatusProxyView.as_view(), name='check_tx_status_proxy'),
    # trading
    path('trade/initiate/', ZkInitiateProxyView.as_view(), name='initiate_proxy'),
    path('trade/accept/', ZkAcceptProxyView.as_view(), name='accept_proxy'),
    path('trade/', ZkTradeProxyView.as_view(), name='trade_proxy'),
    path('trade/get-proofs/', ZkGetProofsProxyView.as_view(), name='get_proofs_proxy'),
    path('trade/merkle-leaves/', MerkleLeavesProxyView.as_view(), name='merkle_leaves'),
    path('trade/generate-proof/', ZkGenerateProofProxyView.as_view(), name='generate_proof_proxy'),
    # account & system
    path('sync-accounts/', SyncAccountsProxyView.as_view(), name='sync_accounts_proxy'),
    path('metadata/', UserMetadataView.as_view(), name='user_metadata'),
    path('update-user/', UpdateUserView.as_view(), name='update_user'),
    path('currencies/<int:user_id>/', CurrenciesView.as_view(), name='currencies'),
    path('user-info/', UserInfoView.as_view(), name='user_info'),
    path('pool-status/', PoolStatusProxyView.as_view(), name='pool_status_proxy'),
    path('public-tokens/', PublicTokensView.as_view(), name='public_tokens'),
    path('delete-account/', DeleteAccountView.as_view(), name='delete_account'),
    # contacts
    path('contacts/', ContactListView.as_view(), name='contact_list'),
    path('contacts/request/', RequestContactView.as_view(), name='request_contact'),
    path('contacts/accept/', AcceptContactView.as_view(), name='accept_contact'),
    path('contacts/<int:contact_id>/', DeleteContactView.as_view(), name='delete_contact'),
    # ai
    path('vola/chat/', AIChatProxyView.as_view(), name='vola_chat_proxy'),
]
