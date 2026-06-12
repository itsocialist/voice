curl -s -w "\n---\nHTTP %{http_code}\n" -X POST \
  "https://api.elevenlabs.io/v1/convai/agents/create" \
  -H "xi-api-key: bcb0500974b5492bc930aa4694261317af48752986a05159924054e1352ce314" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "rq12-llm-field-test-DELETE-ME",
    "conversation_config": {
      "agent": {
        "prompt": {
          "prompt": "test agent for verifying llm field acceptance",
          "llm": "gpt-4o-mini"
        },
        "first_message": "hello",
        "max_duration_seconds": 60
      },
      "tts": {
        "voice_id": "EXAVITQu4vr4xnSDxMaL",
        "model_id": "eleven_v3_conversational"
      }
    }
  }' | tee /tmp/rq12-test.txt


  curl -s "https://api.elevenlabs.io/v1/convai/agents/agent_2801krfk2930fzxtb10ykh9bz0r2" \
  -H "xi-api-key: bcb0500974b5492bc930aa4694261317af48752986a05159924054e1352ce314"