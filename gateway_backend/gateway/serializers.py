# gateway/serializers.py
from django.contrib.auth.models import User
from rest_framework import serializers
from django.contrib.auth import authenticate
from gateway.models import UserProfile

class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField()
    def validate(self, data):
        username = data.get('username')
        password = data.get('password')
        if username and password:
            user = authenticate(username=username, password=password)
            if user:
                if not user.is_active:
                    raise serializers.ValidationError({'Inactive user': 'User' + user.get_username() + ' is inactive'})
                data['user'] = user
            else:
                raise serializers.ValidationError({'Incorrect username or password': ''})
        else:
            raise serializers.ValidationError({'Incorrect username or password': ''})
        return data

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    full_name = serializers.CharField(write_only=True, required=False)
    phone = serializers.CharField(write_only=True, required=False)
    wallet_address = serializers.CharField(write_only=True, required=True)

    class Meta:
        model = User
        fields = ('username', 'password', 'email', 'full_name', 'phone', 'wallet_address')

    def create(self, validated_data):
        full_name_data = validated_data.pop('full_name', '')
        phone_data = validated_data.pop('phone', '')
        wallet_address_data = validated_data.pop('wallet_address')
        email_data = validated_data.get('email', '')

        user = User.objects.create_user(
            username=validated_data['username'],
            password=validated_data['password'],
            email=email_data
        )
        user.is_active = False
        user.save()

        profile = user.profile
        profile.full_name = full_name_data
        profile.email = email_data
        profile.phone = phone_data
        profile.wallet_address = wallet_address_data
        profile.is_email_verified = False
        profile.save()

        return user
