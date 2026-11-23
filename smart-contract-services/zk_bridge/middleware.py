import hmac
import os
from django.http import JsonResponse


_ALLOWED_PATHS_WITHOUT_TOKEN = {
    "/admin/",
}


class InternalServiceAuthMiddleware:
    """
    Rejects any request that does not carry the correct X-Internal-Token header.
    All calls to this service must come through the gateway, which adds the header.
    The ZKP calculator also adds it when fetching merkle leaves.
    """

    def __init__(self, get_response):
        self.get_response = get_response
        self.secret = os.environ.get("INTERNAL_SERVICE_SECRET", "")

    def __call__(self, request):
        path = request.path_info

        if any(path.startswith(p) for p in _ALLOWED_PATHS_WITHOUT_TOKEN):
            return self.get_response(request)

        if not self.secret:
            # Secret not configured — fail closed so misconfiguration is obvious.
            return JsonResponse({"error": "Service not configured (missing INTERNAL_SERVICE_SECRET)."}, status=500)

        token = request.headers.get("X-Internal-Token", "")
        if not token or not hmac.compare_digest(token.encode(), self.secret.encode()):
            return JsonResponse({"error": "Unauthorized."}, status=401)

        return self.get_response(request)
