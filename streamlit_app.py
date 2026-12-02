"""Streamlit host wrapper for the ChatGPT Smart Voice Notes interactive app."""

import re
from pathlib import Path
import streamlit as st

ROOT = Path(__file__).resolve().parent


def _load_bundle() -> tuple[str, str, str, str]:
    index_html = (ROOT / "index.html").read_text(encoding="utf-8")
    styles_css = (ROOT / "styles.css").read_text(encoding="utf-8")
    engine_js = (ROOT / "engine.js").read_text(encoding="utf-8")
    app_js = (ROOT / "app.js").read_text(encoding="utf-8")

    match = re.search(r'<main class="app-shell"[\s\S]*?</main>', index_html)
    app_markup = match.group(0) if match else index_html
    return app_markup, styles_css, engine_js, app_js


APP_HTML, APP_CSS, ENGINE_JS, APP_JS = _load_bundle()


def _build_v2_module() -> str:
    return (
        f"{ENGINE_JS}\n\n"
        f"{APP_JS}\n\n"
        "export default function(component) {\n"
        "  if (window.mountSmartVoiceApp && component && component.parentElement) {\n"
        "    window.mountSmartVoiceApp(component.parentElement);\n"
        "  }\n"
        "}\n"
    )


def _build_v1_document() -> str:
    return (
        "<!DOCTYPE html><html lang='en'><head><meta charset='UTF-8'/>"
        "<meta name='viewport' content='width=device-width, initial-scale=1.0'/>"
        f"<style>{APP_CSS}</style></head><body>"
        f"{APP_HTML}"
        f"<script>{ENGINE_JS}</script>"
        f"<script>{APP_JS}</script>"
        "</body></html>"
    )


st.set_page_config(
    page_title="ChatGPT — Smart Voice Notes",
    page_icon="🎙️",
    layout="centered",
    initial_sidebar_state="collapsed",
)

st.markdown(
    """
    <style>
      .stApp {
        background: radial-gradient(circle at 50% 15%, #1e293b 0%, #0f172a 75%);
      }
      .block-container {
        padding-top: 0.75rem;
        padding-bottom: 0.75rem;
        max-width: 520px;
      }
      header[data-testid="stHeader"],
      [data-testid="stToolbar"],
      [data-testid="stHeaderActionElements"],
      [data-testid="stAppDeployButton"],
      [data-testid="stDecoration"],
      [data-testid="stStatusWidget"],
      .stDeployButton,
      #GithubIcon,
      #MainMenu,
      footer {
        display: none !important;
        visibility: hidden !important;
      }
    </style>
    """,
    unsafe_allow_html=True,
)

if hasattr(st, "components") and hasattr(st.components, "v2") and hasattr(st.components.v2, "component"):
    @st.cache_resource
    def _get_voice_component():
        return st.components.v2.component(
            name="chatgpt_smart_voice_notes",
            html=APP_HTML,
            css=APP_CSS,
            js=_build_v2_module(),
            isolate_styles=True,
        )

    voice_component = _get_voice_component()
    voice_component()
else:
    import streamlit.components.v1 as components

    st.info("Running legacy Streamlit iframe fallback. Upgrade to `streamlit>=1.51.0` for live microphone access.")
    components.html(_build_v1_document(), height=820, scrolling=False)
