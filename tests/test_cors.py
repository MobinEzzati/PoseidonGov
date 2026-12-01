from app.cors import DEFAULT_ORIGIN, allowed_origins


def test_defaults_to_local_dev_origin():
    assert allowed_origins("") == [DEFAULT_ORIGIN]


def test_reads_env_var_when_no_argument(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://poseidon.vercel.app")
    assert allowed_origins() == ["https://poseidon.vercel.app"]


def test_unset_env_var_uses_default(monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    assert allowed_origins() == [DEFAULT_ORIGIN]


def test_multiple_origins_with_whitespace_and_trailing_slash():
    raw = " http://localhost:3000 , https://poseidon.vercel.app/ ,, "
    assert allowed_origins(raw) == [
        "http://localhost:3000",
        "https://poseidon.vercel.app",
    ]
