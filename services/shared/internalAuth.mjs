import { timingSafeEqual} from "node:crypto";

export function requireServiceToken(variableName) {
    const secret = process.env[variableName];

    if(!secret){
        throw new Error(`Missing required environment variable : ${variableName}`);
    }

    const expected = Buffer.from(secret);

    return (req,res,next) => {
        const supplied = Buffer.from(req.get("x-service-token") ?? "");

        if(
            supplied.length !== expected.length || !timingSafeEqual(supplied,expected)
        ){
            return res.status(401).json({error : "invalid service credentials"});
        }

        return next();
    };
}