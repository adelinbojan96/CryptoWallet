from django.contrib import admin
from django.urls import path
from zk_bridge.views import (
    execute_zk_trade,
    register_user,
    balance_view,
    currencies_view,
    initiate_transfer,
    accept_transfer
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/trade/', execute_zk_trade, name='execute_zk_trade'),
    path('api/trade/initiate/', initiate_transfer, name='initiate_transfer'),
    path('api/trade/accept/', accept_transfer, name='accept_transfer'),
    path('api/register/', register_user, name='register_user'),
    path('api/internal/balance/<int:user_id>/', balance_view),
    path('api/internal/currencies/<int:user_id>/', currencies_view),
]
