from django.contrib import admin
from django.urls import path
from zk_bridge.views import execute_zk_trade, register_user

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/trade/', execute_zk_trade, name='execute_zk_trade'),
    path('api/register/', register_user, name='register_user'),
]
