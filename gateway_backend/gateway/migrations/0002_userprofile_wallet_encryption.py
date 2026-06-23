from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('gateway', '0001_initial'),
    ]

    operations = [
        # Only add the column the model gained. The previous AlterField on
        # public_key was invalid (0001 never created that field in the migration
        # state, so `migrate` crashed building this migration), and the
        # wallet_address AlterField was redundant — the live column already holds
        # Fernet ciphertext. Adding a nullable unique column is safe on a
        # populated table (existing rows get NULL; Postgres allows many NULLs).
        migrations.AddField(
            model_name='userprofile',
            name='wallet_hash',
            field=models.CharField(
                blank=True, db_index=True, max_length=64, null=True, unique=True
            ),
        ),
    ]
