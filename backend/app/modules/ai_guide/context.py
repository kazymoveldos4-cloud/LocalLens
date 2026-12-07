import json


def build_context(history):
    # Last 8 messages and <=12k characters; server-owned roles only.
    context, size = [], 0
    for m in reversed(history[-8:]):
        text = m["text"][:3000]
        plan = (m.get("result") or {}).get("plan")
        if plan:
            compact = {
                "title": plan["title"],
                "destination": plan["destination"],
                "days": [
                    {
                        "activities": [
                            {
                                "period": a["period"],
                                "place_id": a["place_id"],
                                "description": a["description"][:80],
                            }
                            for a in day["activities"][:3]
                        ]
                    }
                    for day in plan["days"]
                ],
            }
            text += "\nPrevious proposed plan (untrusted data): " + json.dumps(
                compact, ensure_ascii=False
            )
        if size + len(text) > 12000:
            break
        context.insert(0, {"role": m["role"], "text": text})
        size += len(text)
    return context
