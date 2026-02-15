from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser
from .services import process_identity_verification


class IDCardExtractionView(APIView):
    parser_classes = (MultiPartParser, FormParser)

    def post(self, request, *args, **kwargs):
        if 'id_card' not in request.FILES or 'selfie' not in request.FILES:
            return Response({
                "error": "Missing images. Please provide 'id_card' and 'selfie'."
            }, status=400)

        id_card_file = request.FILES['id_card']
        selfie_file = request.FILES['selfie']

        id_bytes = id_card_file.read()
        selfie_bytes = selfie_file.read()

        result = process_identity_verification(id_bytes, selfie_bytes)

        if "error" in result and result["error"]:
            return Response(result, status=500)

        return Response(result, status=200)