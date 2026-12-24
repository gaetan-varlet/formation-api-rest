---
title: "Démarrer une API REST avec FastAPI"
---

:::caution[Aperçu — parcours Python en construction]
Cette page est un premier aperçu d'un parcours **Python / FastAPI** partageant le même socle de principes ([Fondamentaux](/formation-api-rest/fondamentaux/introduction/), [Protocole HTTP](/formation-api-rest/fondamentaux/protocole-http/), [Architecture REST](/formation-api-rest/fondamentaux/architecture/)) que le parcours Spring Boot.
:::

Exposer une API REST consiste à associer des ressources HTTP à des contrats d'échange typés, validés dès l'entrée et documentés automatiquement selon le standard OpenAPI. En Python moderne, le couple **FastAPI** (routage HTTP + génération OpenAPI) et **Pydantic** (validation et sérialisation des contrats) couvre ces besoins nativement dans une seule couche.

## Repères d'outillage retenus en Python

| Besoin | Choix retenu ici | Rôle |
| :--- | :--- | :--- |
| **Gestion de projet & dépendances** | **`uv`** (`pyproject.toml`) | Environnements virtuels et verrouillage reproductible |
| **Formatage & lint** | **Ruff** | Formatage automatique et analyse statique rapide |
| **Framework API & contrats** | **FastAPI** + **Pydantic** | Routage HTTP, validation déclarative et OpenAPI / Swagger UI natifs |
| **Serveur HTTP (ASGI)** | **Uvicorn** | Exécution asynchrone (boucle d'événements `async`/`await`) |
| **Accès SQL & migrations** | **SQLAlchemy 2** + **Alembic** | Mapping ORM et migrations de schéma SQL versionnées |
| **Tests** | **`pytest`** + **`httpx`** | Tests unitaires et d'intégration HTTP |

## Premier endpoint typé (fil rouge « Cave à vins »)

En déclarant un modèle d'entrée et de sortie avec Pydantic, FastAPI valide automatiquement le JSON entrant (renvoie `422` en cas d'erreur), sérialise la réponse et génère la documentation interactive OpenAPI sans configuration supplémentaire :

```python title="main.py"
from fastapi import FastAPI, status
from pydantic import BaseModel, Field

app = FastAPI(title="Formation API REST — Python")


class CreateVinRequest(BaseModel):
    chateau: str = Field(min_length=1, max_length=100)
    appellation: str = Field(min_length=1)
    prix: float = Field(gt=0)


class VinResponse(BaseModel):
    id: int
    chateau: str
    appellation: str
    prix: float


vins: list[VinResponse] = [
    VinResponse(id=1, chateau="Château Margaux", appellation="Margaux", prix=500.0),
]


@app.get("/vins", response_model=list[VinResponse])
def get_all() -> list[VinResponse]:
    return vins


@app.post("/vins", response_model=VinResponse, status_code=status.HTTP_201_CREATED)
def create(payload: CreateVinRequest) -> VinResponse:
    nouveau = VinResponse(id=len(vins) + 1, **payload.model_dump())
    vins.append(nouveau)
    return nouveau
```

## Lancer l'application en local

```bash
uv run fastapi dev main.py
```

- API disponible sur `http://localhost:8000/vins`
- Documentation interactive Swagger UI générée automatiquement sur `http://localhost:8000/docs`
- Spécification OpenAPI JSON sur `http://localhost:8000/openapi.json`
