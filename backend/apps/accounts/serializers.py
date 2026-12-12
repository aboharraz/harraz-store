"""Read-only public representation of a user.

``password``, ``is_superuser`` and internal permission fields are
never exposed. Role fields are read-only here: a client payload can
never write them (role changes use services.assign_role).
"""
from rest_framework import serializers

from .models import User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "first_name",
            "last_name",
            "role",
            "is_wholesale_approved",
            "wholesale_status",
            "phone",
            "business_name",
            "is_active",
            "date_joined",
        ]
        read_only_fields = fields
