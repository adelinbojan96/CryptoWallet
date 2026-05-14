from django.contrib import admin
from django.urls import path
from django.conf import settings
from django.conf.urls.static import static

from zk_bridge.views import (
    execute_zk_trade,
    initiate_transfer,
    accept_transfer,
    get_merkle_leaves,
    get_transfer_proofs,
    zk_register_empty,
    get_pool_status,
    sync_accounts,
    decommission_user_leaves,
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/trade/', execute_zk_trade, name='execute_zk_trade'),
    path('api/trade/get-proofs/', get_transfer_proofs, name='get_transfer_proofs'),
    path('api/trade/initiate/', initiate_transfer, name='initiate_transfer'),
    path('api/trade/accept/', accept_transfer, name='accept_transfer'),
    path('api/register-empty/', zk_register_empty, name='zk_register_empty'),
    path('api/merkle-leaves/', get_merkle_leaves),
    path('api/pool-status/', get_pool_status),
    path('api/sync-accounts/', sync_accounts),
    path('api/decommission/', decommission_user_leaves, name='decommission_leaves'),
]

if settings.STATICFILES_DIRS:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATICFILES_DIRS[0])
