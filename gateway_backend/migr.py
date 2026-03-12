import os

def find_migration_file(target_name, start_dir="."):
    for root, dirs, files in os.walk(start_dir):
        for file in files:
            if file == target_name:
                return os.path.abspath(os.path.join(root, file))
    return None

filename = "0002_remove_userprofile_full_name_and_more.py"
result = find_migration_file(filename)

if result:
    print(f"Calea către fișier este:\n{result}")
else:
    print("Fișierul nu a fost găsit. Asigură-te că rulezi scriptul din rădăcina proiectului.")
