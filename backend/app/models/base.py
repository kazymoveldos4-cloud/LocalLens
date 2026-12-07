from typing import Annotated

from pydantic import AfterValidator, AnyHttpUrl, BaseModel, ConfigDict, StringConstraints


def https_only(value: AnyHttpUrl) -> AnyHttpUrl:
    if value.scheme != "https" or value.username or value.password:
        raise ValueError("An HTTPS source without credentials is required")
    return value


SourceURL = Annotated[AnyHttpUrl, AfterValidator(https_only)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Record(BaseModel):
    model_config = ConfigDict(extra="ignore")
