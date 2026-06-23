import uuid
from django.db import models
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver

class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    email = models.TextField(blank=True, null=True)
    email_hash = models.CharField(max_length=255, blank=True, db_index=True)
    wallet_address = models.TextField(blank=True, null=True)          # Fernet-encrypted
    public_key = models.TextField(blank=True, null=True)              # Fernet-encrypted
    wallet_hash = models.CharField(max_length=64, unique=True, blank=True, null=True, db_index=True)
    is_email_verified = models.BooleanField(default=False)
    verification_token = models.UUIDField(default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    avatar_id = models.CharField(max_length=50, blank=True, null=True)
    expo_push_token = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return f"{self.user.username} Profile"

class Contact(models.Model):
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='contacts_owned')
    contact_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='contact_of')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('owner', 'contact_user')

    def __str__(self):
        return f"{self.owner.username} -> {self.contact_user.username}"

@receiver(post_save, sender=User)
def create_or_update_user_profile(sender, instance, created, **kwargs):
    if created:
        UserProfile.objects.get_or_create(user=instance)
