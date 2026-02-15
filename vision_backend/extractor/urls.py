from django.urls import path, include
from .views import IDCardExtractionView

urlpatterns = [
    path('extract-id/', IDCardExtractionView.as_view(), name='extract_id'),
    path('api/v1/', include('extractor.urls'))
]