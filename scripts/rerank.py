"""Score query/passage pairs over private pipes. Only the ranking sees truncated text."""
import json
import os
import sys

os.environ["TOKENIZERS_PARALLELISM"] = "false"
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

tokenizer = Tokenizer.from_file("tokenizer.json")
tokenizer.enable_truncation(max_length=512)
tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
options = ort.SessionOptions()
options.intra_op_num_threads = 4
options.add_session_config_entry("session.intra_op.allow_spinning", "0")
session = ort.InferenceSession("model.onnx", options, providers=["CPUExecutionProvider"])


def score(question, passages):
    pairs = tokenizer.encode_batch([(question, passage) for passage in passages])
    inputs = {"input_ids": np.array([p.ids for p in pairs], dtype=np.int64),
              "attention_mask": np.array([p.attention_mask for p in pairs], dtype=np.int64)}
    return session.run(None, inputs)[0].reshape(-1).tolist()


score("Warm up", ["Local note"])
print("ready", flush=True)
for line in sys.stdin:
    request = json.loads(line)
    scores = score(request["question"], request["passages"])
    print(json.dumps(scores, allow_nan=False), flush=True)
